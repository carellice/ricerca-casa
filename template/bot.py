"""Archivio case + Telegram.

Uso:
  python bot.py add [nuove.json]   (stdin o file) aggiunge case (lista JSON); salta id/url gia' noti, anche se esclusi
  python bot.py sync               legge i bottoni premuti su Telegram (Escludi / Preferita)
  python bot.py avvisa "testo"     manda un messaggio nella chat delle case
  python bot.py send               invia su Telegram le case non ancora inviate
  python bot.py list               stampa id, stato e url (per la ricerca: cosa saltare)
"""
import html
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from datetime import date

DIR = os.path.dirname(os.path.abspath(__file__))
CASE = os.path.join(DIR, "case.json")
CRITERI = os.path.join(DIR, "criteri.json")
OFFSET = os.path.join(DIR, ".tg_offset")
ULTIMA = os.path.join(DIR, ".ultima_ricerca")  # quando e' partita l'ultima ricerca chiesta da Telegram
PROMPT = os.path.join(DIR, "prompt_giornaliero.md")
PAUSA_MIN = 30  # una ricerca da Telegram al massimo ogni 30 minuti: ognuna consuma utilizzo di Claude
TG_LOCALE = os.path.join(DIR, "telegram.json")  # {"token": ...}, creato da setup.py telegram
TG_CONFIG = os.path.expanduser("~/.claude/telegram-notify/config.json")  # alternativa: plugin telegram-notify
STATI = {"nuova", "vista", "preferita", "esclusa"}


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)  # scrittura atomica: niente file a meta' se si interrompe


def set_stato(cid, stato):
    if stato not in STATI:
        raise ValueError(stato)
    case = load(CASE, [])
    for c in case:
        if c["id"] == cid:
            c["stato"] = stato
            if stato == "esclusa":
                togli_da_telegram(c)
            elif c.get("inviata") and not c.get("tg_msg"):
                c["inviata"] = False  # ripristinata dopo la cancellazione: la rimanda al prossimo send
            save(CASE, case)
            return c
    return None


def via(c):
    """'Via Carlo Muscetta 172' -> 'carlo muscetta' (senza tipo di strada e civico)."""
    s = (c.get("indirizzo") or "").lower().split(",")[0]
    s = re.sub(r"^(via|viale|piazza|largo|vicolo|circonvallazione)\s+(del|della|dei|delle|di)?\s*", "", s)
    return re.sub(r"[\s\d]+(snc|s\.n\.c)?$", "", s).strip()


def stessa_casa(a, b):
    """Stessa casa su siti diversi: prezzo uguale, mq simili, stessa via o coordinate vicine."""
    if not a.get("prezzo") or a.get("prezzo") != b.get("prezzo"):
        return False
    if a.get("lat") and b.get("lat"):  # mq non confrontati: i siti mischiano commerciali e calpestabili
        return abs(a["lat"] - b["lat"]) < 0.002 and abs(a["lon"] - b["lon"]) < 0.003
    if a.get("mq") and b.get("mq") and abs(a["mq"] - b["mq"]) > 15:
        return False
    return bool(via(a)) and via(a) == via(b)


def add(nuove):
    case = load(CASE, [])
    noti = {c["id"] for c in case} | {c.get("url") for c in case}
    aggiunte = 0
    for n in nuove:
        if not n.get("id") or not n.get("url"):
            print("scartata, manca id o url:", n)
            continue
        if n["id"] in noti or n["url"] in noti:
            continue
        doppia = next((c for c in case if stessa_casa(n, c)), None)
        if doppia:
            print("gia' presente come", doppia["id"], "(" + doppia["stato"] + "):", n["id"])
            continue
        if len(n["id"].encode()) > 60:  # limite callback_data Telegram (64 byte)
            print("scartata, id troppo lungo:", n["id"])
            continue
        n.setdefault("stato", "nuova")
        n.setdefault("trovata", date.today().isoformat())
        n["inviata"] = False
        case.append(n)
        noti |= {n["id"], n["url"]}
        aggiunte += 1
    save(CASE, case)
    print("aggiunte:", aggiunte)


# ---------- Telegram ----------

def tg(method, params):
    token = (load(TG_LOCALE, None) or load(TG_CONFIG, {}))["token"]
    data = urllib.parse.urlencode(params).encode()
    url = "https://api.telegram.org/bot{}/{}".format(token, method)
    with urllib.request.urlopen(url, data=data, timeout=40) as r:
        res = json.load(r)
    if not res.get("ok"):
        raise RuntimeError(res)
    return res["result"]


def bottoni(c):
    if c["stato"] == "esclusa":
        rows = [[{"text": "❌ Esclusa — ripristina", "callback_data": "r:" + c["id"]}]]
    else:
        pref = "⭐ Preferita" if c["stato"] == "preferita" else "☆ Preferita"
        rows = [[{"text": "❌ Escludi", "callback_data": "x:" + c["id"]},
                 {"text": pref, "callback_data": "p:" + c["id"]}]]
    return json.dumps({"inline_keyboard": rows})


def testo(c):
    e = lambda v: html.escape(str(v))
    righe = ["<b>{}</b>".format(e(c.get("titolo", "Casa")))]
    info = []
    if c.get("prezzo"):
        info.append("{:,} €".format(int(c["prezzo"])).replace(",", "."))
    if c.get("mq"):
        info.append("{} m²".format(c["mq"]))
    if c.get("locali"):
        info.append("{} locali".format(c["locali"]))
    if info:
        righe.append(" · ".join(e(i) for i in info))
    if c.get("data_annuncio"):
        righe.append("📅 " + e(c["data_annuncio"]))
    luogo = " — ".join(e(c[k]) for k in ("zona", "indirizzo") if c.get(k))
    if luogo:
        righe.append(luogo)
    if c.get("note"):
        righe.append("<i>{}</i>".format(e(c["note"])))
    righe.append('<a href="{}">Apri annuncio ({})</a>'.format(e(c["url"]), e(c.get("fonte", "link"))))
    return "\n".join(righe)


def togli_da_telegram(c):
    """Cancella da Telegram il messaggio di una casa esclusa. Se Telegram rifiuta
    (es. bot senza permesso), lascia il messaggio col bottone "Esclusa - ripristina"."""
    if not c.get("tg_msg"):
        return
    chat = c.get("tg_chat") or load(CRITERI, {}).get("telegram_chat")
    try:
        tg("deleteMessage", {"chat_id": chat, "message_id": c["tg_msg"]})
        c["tg_msg"] = None
    except Exception:
        try:
            tg("editMessageReplyMarkup", {"chat_id": chat, "message_id": c["tg_msg"], "reply_markup": bottoni(c)})
        except Exception:
            pass  # messaggio gia' sparito o identico: lo stato e' salvato comunque


def send():
    chat = load(CRITERI, {})["telegram_chat"]
    case = load(CASE, [])
    da_inviare = [c for c in case if not c.get("inviata") and c["stato"] != "esclusa"]
    if not da_inviare:
        tg("sendMessage", {"chat_id": chat, "text": "🏠 Ricerca casa: nessuna novità oggi."})
        return
    tg("sendMessage", {"chat_id": chat, "text": "🏠 Ricerca casa: {} nuove case".format(len(da_inviare))})
    for c in da_inviare:
        msg = tg("sendMessage", {"chat_id": chat, "text": testo(c), "parse_mode": "HTML",
                                 "reply_markup": bottoni(c)})
        c["inviata"] = True
        c["tg_msg"] = msg["message_id"]
        c["tg_chat"] = chat
        save(CASE, case)  # salva dopo ogni invio: se cade la rete non rimanda i doppioni


def avvisa(testo):
    tg("sendMessage", {"chat_id": load(CRITERI, {})["telegram_chat"], "text": testo})


def avvia_ricerca():
    """Parola chiave scritta nella chat: lancia la ricerca con Claude Code da terminale, in background."""
    try:
        passati = time.time() - os.path.getmtime(ULTIMA)
    except FileNotFoundError:
        passati = None
    if passati is not None and passati < PAUSA_MIN * 60:
        return avvisa("⏳ Ricerca già avviata {} minuti fa: riprova tra {} minuti.".format(
            int(passati // 60), PAUSA_MIN - int(passati // 60)))
    # l'installer ufficiale mette claude in ~/.local/bin, che puo' mancare dal PATH di questo processo
    exe = shutil.which("claude", path=os.environ.get("PATH", "") + os.pathsep + os.path.expanduser("~/.local/bin"))
    if not exe:
        return avvisa("⚠️ Claude Code da terminale non è installato su questo computer: ricerca non avviata.")
    py = sys.executable
    prompt = ("Ricerca chiesta da Telegram, senza nessuno davanti allo schermo: nessuno può approvare nulla. "
              "Non c'è il browser integrato: usa Claude in Chrome anche per casa.it. Se Chrome non è collegato, "
              "avvisa con bot.py avvisa e fermati.\n"
              "Permessi: puoi solo leggere file, usare Chrome, scrivere il file nuove.json e lanciare bot.py. "
              "Scrivi i comandi esattamente così, uno per volta, senza cd, pipe, && o redirezioni: "
              '"{0}" bot.py sync | "{0}" bot.py list | "{0}" bot.py add nuove.json | "{0}" bot.py send | '
              '"{0}" bot.py avvisa "testo". Per add, scrivi prima le case in nuove.json con lo strumento Write.\n\n'
              .format(py) + open(PROMPT, encoding="utf-8").read())
    open(ULTIMA, "w").close()
    log = open(os.path.join(DIR, "ricerca_telegram.log"), "w", encoding="utf-8")
    # solo gli strumenti che servono: legge pagine web non fidate, quindi niente Bash libero
    strumenti = ["Read", "ToolSearch", "mcp__claude-in-chrome", "Edit(./nuove.json)",  # Edit copre anche Write
                 'Bash("{}" bot.py:*)'.format(py), "Bash({} bot.py:*)".format(py),
                 'Bash("{}" bot.py:*)'.format(py.replace("\\", "/"))]
    # plugin telegram-notify: il suo riepilogo automatico chiederebbe un'approvazione che qui nessuno puo' dare
    env = dict(os.environ, TELEGRAM_NOTIFY_HOME=os.path.join(DIR, ".tg_notify_spento"))
    p = subprocess.Popen([exe, "-p", "--chrome", "--allowedTools", *strumenti], cwd=DIR, stdin=subprocess.PIPE,
                         stdout=log, stderr=subprocess.STDOUT, text=True, encoding="utf-8", env=env,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    p.stdin.write(prompt)
    p.stdin.close()
    avvisa("🔎 Ricerca avviata: le case nuove arrivano qui tra qualche minuto.")


def sync(avvia=True):
    """Applica i bottoni premuti e la parola chiave scritta nella chat. Ritorna quante case sono cambiate.
    avvia=False (dentro una ricerca gia' in corso): la parola chiave riceve solo una risposta."""
    try:
        offset = int(open(OFFSET).read())
    except (FileNotFoundError, ValueError):
        offset = 0
    ups = tg("getUpdates", {"offset": offset, "timeout": 0,
                            "allowed_updates": '["callback_query","channel_post","message"]'})
    criteri = load(CRITERI, {})
    parola = criteri.get("parola_chiave", "cerca").strip().lower()
    cambiate, chiesta = 0, False
    for u in ups:
        offset = u["update_id"] + 1
        m = u.get("channel_post") or u.get("message")
        if m and str(m["chat"]["id"]) == str(criteri.get("telegram_chat")) \
                and (m.get("text") or "").strip().lower() == parola:
            chiesta = True
        q = u.get("callback_query")
        if not q or ":" not in q.get("data", ""):
            continue
        azione, cid = q["data"].split(":", 1)
        case = load(CASE, [])
        c = next((c for c in case if c["id"] == cid), None)
        if c:
            if azione == "x":
                c["stato"] = "esclusa"
                togli_da_telegram(c)
            elif azione == "r":
                c["stato"] = "vista"
            elif azione == "p":
                c["stato"] = "vista" if c["stato"] == "preferita" else "preferita"
            save(CASE, case)
            cambiate += 1
            try:
                if not c.get("tg_msg"):
                    raise LookupError  # messaggio cancellato: niente bottoni da aggiornare
                tg("editMessageReplyMarkup", {"chat_id": q["message"]["chat"]["id"],
                                              "message_id": q["message"]["message_id"],
                                              "reply_markup": bottoni(c)})
            except Exception:
                pass  # messaggio troppo vecchio o identico: lo stato e' salvato comunque
        try:
            tg("answerCallbackQuery", {"callback_query_id": q["id"]})
        except Exception:
            pass  # risposta oltre il tempo limite: innocuo
        with open(OFFSET, "w") as f:
            f.write(str(offset))
    with open(OFFSET, "w") as f:  # salva anche dopo messaggi senza bottoni
        f.write(str(offset))
    if chiesta:
        avvia_ricerca() if avvia else avvisa("🔎 Una ricerca è già in corso: le case arrivano tra poco.")
    return cambiate


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "add":
        dati = open(sys.argv[2], "rb").read() if len(sys.argv) > 2 else sys.stdin.buffer.read()
        add(json.loads(dati.decode("utf-8")))  # Windows: stdin non e' UTF-8
    elif cmd == "sync":
        print("cambiate:", sync(avvia=False))  # da terminale gira dentro una ricerca: non ne lancia un'altra
    elif cmd == "avvisa":
        avvisa(" ".join(sys.argv[2:]))
    elif cmd == "send":
        send()
    elif cmd == "selftest":
        a = {"prezzo": 275000, "mq": 90, "indirizzo": "Via Arturo Onofri 15", "lat": 41.9802, "lon": 12.5631}
        assert via(a) == "arturo onofri"
        assert stessa_casa({"prezzo": 275000, "mq": 90, "lat": 41.9798, "lon": 12.5633}, a)
        assert stessa_casa({"prezzo": 275000, "mq": 88, "indirizzo": "Via Arturo Onofri, 15"}, a)
        assert not stessa_casa({"prezzo": 270000, "mq": 90, "indirizzo": "Via Arturo Onofri"}, a)
        print("ok")
    elif cmd == "list":
        for c in load(CASE, []):
            print(c["id"], c["stato"], c["url"])
    else:
        print(__doc__)
