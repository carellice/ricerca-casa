"""Installa o aggiorna la ricerca casa in una cartella. Solo libreria standard, Python 3.8+.

  python setup.py <cartella>            copia/aggiorna il codice, crea il lanciatore per il sistema operativo
  python setup.py telegram <cartella>   da lanciare nel PROPRIO terminale: chiede il token del bot
                                        (non va mai incollato nella chat) e trova l'id della chat/canale

Rilanciare l'installazione aggiorna solo il codice: criteri.json, case.json e telegram.json restano.
"""
import getpass
import json
import os
import platform
import shutil
import stat
import sys
import urllib.parse
import urllib.request

SKILL = os.path.dirname(os.path.abspath(__file__))
TEMPLATE = os.path.join(SKILL, "template")
DATI = {"criteri.json", "case.json", "telegram.json"}  # dati dell'utente: mai sovrascritti


def lanciatore(dest):
    """File da doppio clic che apre l'interfaccia, diverso per sistema operativo."""
    py, so = sys.executable, platform.system()
    if so == "Windows":
        nome, testo = "Apri ricerca casa.bat", '@echo off\r\ncd /d "%~dp0"\r\n"{}" app.py\r\n'.format(py)
    else:  # macOS: .command si apre col doppio clic dal Finder; Linux: .sh
        nome = "Apri ricerca casa.command" if so == "Darwin" else "apri-ricerca-casa.sh"
        testo = '#!/bin/sh\ncd "$(dirname "$0")"\nexec "{}" app.py\n'.format(py)
    p = os.path.join(dest, nome)
    with open(p, "w", encoding="utf-8", newline="") as f:
        f.write(testo)
    if so != "Windows":
        os.chmod(p, os.stat(p).st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    return nome


def installa(dest):
    dest = os.path.abspath(dest)
    os.makedirs(dest, exist_ok=True)
    copiati = []
    for f in sorted(os.listdir(TEMPLATE)):
        src = os.path.join(TEMPLATE, f)
        if f == "criteri.esempio.json":
            if not os.path.exists(os.path.join(dest, "criteri.json")):
                shutil.copy(src, os.path.join(dest, "criteri.json"))
                copiati.append("criteri.json")
        elif f == "prompt_giornaliero.md":  # prompt del task delle 7 con i percorsi di questo computer
            testo = open(src, encoding="utf-8").read()
            testo = testo.replace("{CARTELLA}", dest).replace("{PYTHON}", sys.executable)
            with open(os.path.join(dest, f), "w", encoding="utf-8") as out:
                out.write(testo)
            copiati.append(f)
        elif f not in DATI:
            shutil.copy(src, os.path.join(dest, f))
            copiati.append(f)
    if not os.path.exists(os.path.join(dest, "case.json")):
        with open(os.path.join(dest, "case.json"), "w", encoding="utf-8") as out:
            out.write("[]")
    print(json.dumps({"sistema": platform.system(), "versione": platform.release(),
                      "python": sys.executable, "cartella": dest, "copiati": copiati,
                      "lanciatore": lanciatore(dest)}, ensure_ascii=False, indent=2))


def telegram(dest):
    dest = os.path.abspath(dest)
    token = getpass.getpass("Token del bot (da @BotFather, non viene mostrato): ").strip()

    def tg(method, **params):
        url = "https://api.telegram.org/bot{}/{}".format(token, method)
        with urllib.request.urlopen(url, data=urllib.parse.urlencode(params).encode(), timeout=60) as r:
            return json.load(r)["result"]

    try:
        bot = tg("getMe")
    except Exception:
        sys.exit("Token non valido o rete assente.")
    with open(os.path.join(dest, "telegram.json"), "w", encoding="utf-8") as f:
        json.dump({"token": token}, f)
    print("Bot @{} ok. Ora scrivi un messaggio al bot, oppure aggiungilo come amministratore a un"
          " canale/gruppo e scrivi lì. Attendo fino a 3 minuti...".format(bot["username"]))
    offset = 0
    for _ in range(6):
        for u in tg("getUpdates", offset=offset, timeout=30,
                    allowed_updates='["message","channel_post","callback_query"]'):
            offset = u["update_id"] + 1
            m = u.get("message") or u.get("channel_post")
            if not m:
                continue
            chat = m["chat"]
            p = os.path.join(dest, "criteri.json")
            criteri = json.load(open(p, encoding="utf-8"))
            criteri["telegram_chat"] = str(chat["id"])
            with open(p, "w", encoding="utf-8") as f:
                json.dump(criteri, f, ensure_ascii=False, indent=2)
            tg("getUpdates", offset=offset, timeout=0)  # conferma: il messaggio non torna al bot
            tg("sendMessage", chat_id=chat["id"], text="🏠 Ricerca casa collegata a questa chat.")
            print("Collegato a:", chat.get("title") or chat.get("first_name"), "(" + chat["type"] + ")")
            return
    sys.exit("Nessun messaggio ricevuto. Riprova.")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == "telegram":
        telegram(a[1])
    elif len(a) == 1:
        installa(a[0])
    else:
        print(__doc__)
