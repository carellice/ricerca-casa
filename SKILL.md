---
name: ricerca-casa
description: Installa, configura o riconfigura un sistema di ricerca casa (acquisto) su casa.it, immobiliare.it e idealista.it con mappa delle zone, criteri, archivio con esclusione delle case già viste, invio su Telegram con bottoni Escludi/Preferita e ricerca automatica ogni mattina. Usala quando l'utente vuole cercare casa in Italia, impostare o cambiare zone, budget o caratteristiche della ricerca, collegare Telegram, cambiare l'orario della ricerca giornaliera, o rifare la configurazione da capo.
---

# Ricerca casa

Sistema già pronto in `template/`, da installare con `setup.py` (solo libreria standard di Python). Funziona su Windows, macOS e Linux: `setup.py` riconosce il sistema operativo e crea il file giusto da aprire col doppio clic.

Cosa ottiene l'utente:
- **Interfaccia** (`app.py` → http://localhost:8765): mappa Leaflet con le zone (cerchi da cliccare), criteri modificabili, elenco case con schede Da vedere / Preferite / Escluse.
- **Archivio** `case.json`: una casa esclusa non torna più, nemmeno se compare su un altro sito (`bot.py` riconosce lo stesso annuncio da prezzo + coordinate o via).
- **Telegram**: ogni casa arriva con i bottoni ❌ Escludi e ⭐ Preferita e, se il sito la dà, la data dell'annuncio (immobiliare.it: pubblicazione; casa.it: ultimo aggiornamento; idealista non la mostra). Escludere una casa, da Telegram o dall'interfaccia, ne cancella il messaggio; non viene mai rimandata. Se viene ripristinata dall'interfaccia, torna al prossimo invio.
- **Ricerca giornaliera** a un orario scelto, come task schedulato dell'app desktop di Claude.

## 1. Sistema operativo e Python

Prima di tutto riconosci il sistema: su Windows esiste `py`/`python`, su macOS e Linux `python3`. Prova nell'ordine `python3 --version`, `python --version`, `py -3 --version` e usa il primo che dà Python ≥ 3.8 (su Windows attenzione all'alias finto del Microsoft Store, che apre lo Store invece di girare). Se manca Python, di' all'utente come installarlo per il suo sistema (python.org, oppure `brew install python` su macOS, `sudo apt install python3` su Debian/Ubuntu) e fermati finché non c'è.

D'ora in poi chiamalo PY e usa sempre il percorso completo che stampa `setup.py` (campo `python`): serve al task schedulato, che non eredita il PATH.

## 2. Installare (o aggiornare il codice)

Chiedi all'utente in che cartella mettere la ricerca (proponi una cartella `Ricerca casa` sul Desktop o nella cartella attuale), poi:

```
PY "<percorso di questa skill>/setup.py" "<cartella>"
```

Stampa in JSON: sistema operativo, percorso di Python, file copiati e nome del lanciatore (`Apri ricerca casa.bat` su Windows, `Apri ricerca casa.command` su macOS, `apri-ricerca-casa.sh` su Linux). Rilanciato su una cartella esistente aggiorna solo il codice: `criteri.json`, `case.json` e `telegram.json` non vengono toccati.

## 3. Criteri: chiedili, non inventarli

Usa domande a scelta (AskUserQuestion) e salva tutto in `<cartella>/criteri.json`. I campi sono quelli di `template/criteri.esempio.json`, che è un esempio su Roma Nord da sostituire:
- **Contratto e budget**: `contratto` ("vendita"), `budget_max` in euro (intero).
- **Locali e superficie**: `locali_min`, `locali_max`, `mq_min`.
- **Obbligatori**, sottoinsieme di `ristrutturato`, `posto_auto`, `cantina`, `balcone`, `ascensore`. Una casa che di sicuro non li ha viene scartata. Se l'annuncio non dice nulla resta, con la nota "da verificare".
- **Preferenze e note**: testo libero (es. "chiavi in mano"), mostrato nell'interfaccia.
- **Zone**: `{nome, lat, lon, attiva}`, cerchi di raggio `raggio_km` (1.2 di default). Geocodifica ogni quartiere con Nominatim (`https://nominatim.openstreetmap.org/search?format=json&q=<quartiere>, <città>`) dal browser, e controlla sulla mappa che i cerchi coprano senza buchi l'area che l'utente intende. Se ci sono buchi, aggiungi zone o alza `raggio_km`.
- **`siti`**: dove cercare su ciascun sito.
  - `citta` è lo slug della città nelle URL (es. `roma`, `milano`); `citta_nome` è il nome come appare nei titoli (es. `Roma`).
  - `casait_zone` sono gli slug delle pagine quartiere di casa.it (`https://www.casa.it/vendita/residenziale/<citta>/<slug>/`). Trovali aprendo la pagina della città nel browser e leggendo i link dei quartieri, poi scegli quelli che coprono le zone.
  - `idealista_zone` sono gli slug delle zone di idealista (`https://www.idealista.it/vendita-case/<citta>/<slug>/`). Si trovano allo stesso modo, con Claude in Chrome.
  - immobiliare.it non ha bisogno di slug: cerca nel rettangolo che contiene tutte le zone.
  - `agenzie`: lista di `{nome, url}` dei siti delle agenzie immobiliari di zona, per trovare annunci che non stanno sui portali. Chiedi all'utente i CAP della zona. Le agenzie Tecnocasa e Tecnorete sono nell'elenco `https://www.tecnocasa.it/agenzie/immobiliari+residenziali/<provincia>/<citta>.html`: filtra per CAP, apri la scheda di ogni agenzia e prendi il suo sito `https://romaNNN.tecnocasa.it` (o `.tecnorete.it`). Tieni solo i siti che non reindirizzano a www.tecnocasa.it: questi li legge `tecnocasa.js`. Le altre agenzie cercale sul web e sulle pagine agenzie di casa.it; aggiungi solo quelle con un sito proprio che elenca gli annunci: Claude li legge a mano, quindi poche e buone. Lista vuota se l'utente non vuole le agenzie.
- `telegram_chat`: lo scrive il passo 4.

Chiedi anche se c'è un sito da escludere. Se sì, toglilo dal prompt giornaliero.

## 4. Telegram

Il token del bot è un segreto: **non chiederlo mai in chat e non scriverlo mai tu**. Spiega all'utente:
1. Su Telegram apri @BotFather, invia `/newbot` e copia il token.
2. Per ricevere le case in un canale o gruppo (anche condiviso con il partner), aggiungi il bot come amministratore con il permesso "Pubblica messaggi". Altrimenti basta la chat privata con il bot.
3. Nel **proprio** terminale lancia `PY "<skill>/setup.py" telegram "<cartella>"`. Se esiste uno strumento che apre un comando nel terminale dell'utente, usalo. Lo script chiede il token senza mostrarlo, poi aspetta un messaggio nella chat o nel canale e salva l'id in `criteri.json`.

In alternativa, se è installato il plugin telegram-notify, `bot.py` usa il suo token (`~/.claude/telegram-notify/config.json`). In quel caso basta impostare `telegram_chat`.

Telegram lascia cancellare a un bot solo i propri messaggi e, di regola, entro 48 ore dall'invio: se la cancellazione fallisce il messaggio resta con il bottone "Esclusa — ripristina". I bottoni Escludi e Preferita si applicano quando gira `bot.py sync`, cioè a ogni ricerca o ogni 20 secondi mentre l'interfaccia è aperta. In un canale li possono premere solo gli amministratori.

## 5. Prima ricerca, a mano

Esegui i passi di `<cartella>/prompt_giornaliero.md` (il file lo crea `setup.py` con i percorsi già inseriti). In sintesi:
- **casa.it**: `casa_it.js` nel browser integrato.
- **immobiliare.it e idealista**: `immobiliare.js` e `idealista.js` in Claude in Chrome, perché bloccano il browser integrato.
- **Agenzie di zona**: `tecnocasa.js` su ogni sito Tecnocasa/Tecnorete, lettura a mano per gli altri siti, sempre in Chrome.
- **Chiusura**: `bot.py add`, poi `bot.py send`.

Controlla che `letti` o `candidati` non siano 0. Se lo sono, il sito è cambiato oppure gli slug sono sbagliati: correggi `siti` in criteri.json, non il codice.

Regole fisse, valide anche per il task giornaliero:
- Non aggirare mai captcha o blocchi anti-bot: salta il sito e avvisa l'utente.
- Sui banner cookie scegli l'opzione che rifiuta i cookie non necessari.
- Niente password o dati personali nei siti.

## 6. Ricerca giornaliera

Usa lo strumento `create_scheduled_task` (server MCP scheduled-tasks dell'app desktop):
- **taskId**: `ricerca-casa-mattino`
- **cronExpression**: l'orario scelto dall'utente in ora locale, es. `0 7 * * *`
- **prompt**: `Leggi con Read il file <cartella>/prompt_giornaliero.md e segui le sue istruzioni, passo per passo.` Così le modifiche al file valgono subito anche per il task.

Se lo strumento non c'è (Claude Code da terminale), di' all'utente che la ricerca automatica richiede l'app desktop di Claude. Chiedere "cerca casa" a mano funziona sempre.

Spiega i limiti senza giri di parole:
- Il task parte solo se l'app desktop di Claude è aperta e il computer è acceso.
- immobiliare.it e idealista funzionano solo se Chrome è aperto con l'estensione Claude collegata. Se non lo è, quei due siti vengono saltati e arriva un avviso su Telegram.

## Ricerca su richiesta da Telegram

Scrivendo la parola chiave (`parola_chiave` in criteri.json, di default `cerca`) nella chat o nel canale delle case, la ricerca parte subito. Vale solo per i messaggi di quella chat.
- La legge `app.py`, quindi la mappa deve essere aperta. `bot.py` lancia Claude Code da terminale (`claude -p --chrome`) con il prompt di `prompt_giornaliero.md`, usando Chrome per tutti i siti, agenzie comprese.
- Gli strumenti sono limitati a Read, ToolSearch, Claude in Chrome e `bot.py`, perché la ricerca legge pagine web non fidate.
- Una ricerca al massimo ogni 30 minuti (`PAUSA_MIN` in bot.py). La parola chiave scritta durante una ricerca già in corso riceve solo una risposta.
- Serve Claude Code da terminale con l'accesso fatto. L'utente lo installa da sé: https://claude.com/claude-code, poi `claude` e `/login`. Se `claude` non è nel PATH, il bot lo dice nella chat.

## Riconfigurare

- **Budget, locali, obbligatori, zone accese o spente**: dall'interfaccia ("Salva criteri"), oppure modificando `criteri.json`. Effetto dalla ricerca successiva.
- **Zone nuove o città nuova**: ripeti la geocodifica e gli slug del passo 3.
- **Ripartire da zero**: fai prima un backup di `case.json` (`case_backup_<data>.json`), poi scrivi `[]`. Attenzione: le case escluse torneranno a comparire.
- **Orario**: `update_scheduled_task` con la nuova cronExpression.
- **Codice aggiornato in questa skill**: rilancia il passo 2.
