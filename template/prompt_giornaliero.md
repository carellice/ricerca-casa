Ricerca casa giornaliera. Cartella di lavoro: {CARTELLA} (usa sempre percorsi assoluti). Python: "{PYTHON}". Rispondi nella lingua dell'utente, in modo sintetico.

File:
- criteri.json: budget_max, locali_min/max, mq_min, obbligatori (ristrutturato, posto_auto, cantina, balcone, ascensore), note, raggio_km, zone (nome, lat, lon, attiva), siti (citta, citta_nome, casait_zone, idealista_zone). L'utente li modifica dall'interfaccia: leggili ogni volta, non dare nulla per scontato.
- case.json: archivio di tutte le case già trovate, con stato nuova/vista/preferita/esclusa. Non riproporre MAI una casa già presente (soprattutto se esclusa).
- bot.py: `sync` (applica i bottoni Escludi/Preferita premuti su Telegram), `list` (id già noti), `add` (stdin: lista JSON di case nuove; scarta da sola i doppioni per id/url e la stessa casa già trovata su un altro sito, anche se esclusa), `send` (invia su Telegram le case non ancora inviate, con bottoni; se non ce ne sono manda "nessuna novità").
- casa_it.js, immobiliare.js, idealista.js: uno script per sito. Ognuno ritorna una stringa JSON con {trovate, scartate}.

Come eseguire uno script: leggi il file e passalo a javascript_tool preceduto da `const criteri = <contenuto di criteri.json>;` e `const noti = [<tutti gli id da bot.py list>];`. Per risparmiare output restituisci solo `trovate` e il numero di scartate, es. `const R = JSON.parse(await (async ...)(criteri, noti)); JSON.stringify({trovate: R.trovate, n: R.scartate.length})`. Se l'output viene troncato, salva R in window.R e leggi le trovate a pezzi.

Passi, in ordine:
1. `"{PYTHON}" bot.py sync` per applicare le esclusioni fatte dal telefono.
2. Leggi criteri.json e `"{PYTHON}" bot.py list`.
3. casa.it — browser integrato (strumenti mcp__Claude_Browser__*): apri https://www.casa.it/ ed esegui casa_it.js.
4. immobiliare.it e idealista.it — Claude in Chrome (strumenti mcp__claude-in-chrome__*; il browser integrato è bloccato da questi siti). Carica gli strumenti con ToolSearch in una sola chiamata, poi tabs_context_mcp con createIfEmpty. Apri https://www.immobiliare.it/ ed esegui immobiliare.js; poi apri https://www.idealista.it/ ed esegui idealista.js. Se compare il banner cookie scegli "Continua senza accettare" (o l'opzione che rifiuta i cookie non necessari). Se compare un captcha o una pagina di blocco: NON aggirarlo, salta quel sito e scrivilo nel messaggio finale. Se Chrome non è connesso, salta questi due siti e scrivilo su Telegram (vedi sotto). Alla fine chiudi la scheda aperta (tabs_close_mcp).
5. Unisci le `trovate` dei tre siti e passale tutte insieme a `"{PYTHON}" bot.py add` (formato: [{"id","url","fonte","titolo","prezzo","mq","locali","zona","indirizzo","lat","lon","note","data_annuncio"}]). Poi `"{PYTHON}" bot.py send`.

Se un sito cambia struttura e lo script non trova nulla (0 risultati letti), adatta la lettura al volo per oggi e scrivi nel riepilogo finale cosa è cambiato. Per avvisare l'utente di un sito saltato o di un errore manda un messaggio Telegram eseguendo, dalla cartella di lavoro: "{PYTHON}" -c "import bot; bot.tg('sendMessage', {'chat_id': bot.load(bot.CRITERI, {})['telegram_chat'], 'text': 'Ricerca casa: <motivo>'})"
