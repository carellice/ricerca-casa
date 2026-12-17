<p align="center">
  <img src="assets/icon.png" alt="Icona di Ricerca casa" width="160" height="160">
</p>

<h1 align="center">Ricerca casa</h1>

<p align="center"><b>Claude cerca casa per te su casa.it, immobiliare.it, idealista e sui siti delle agenzie di zona ogni mattina, e ti manda su Telegram solo gli annunci nuovi che rispettano i tuoi criteri.</b></p>

<p align="center">Skill per Claude Code · Italia · Windows, macOS e Linux · Gratuita</p>

---

## Cosa fa

Ricerca casa è una skill per [Claude Code](https://claude.com/claude-code). Ti guida passo per passo e installa:

- **una mappa** delle tue zone, che si apre nel browser (http://localhost:8765). Le zone sono cerchi da accendere e spegnere con un clic. Da lì cambi budget, locali, metri quadri e caratteristiche obbligatorie, e vedi le case trovate divise in Da vedere, Preferite ed Escluse;
- **una ricerca** sui tre portali che scarta da sola le case fuori budget, fuori zona, da ristrutturare, all'asta o in nuda proprietà, oppure senza le caratteristiche obbligatorie (posto auto, cantina, ascensore, balcone);
- **Telegram**: ogni casa nuova arriva in chat, o in un canale condiviso con chi cerca casa con te, con prezzo, metri quadri, zona, data dell'annuncio e i bottoni **❌ Escludi** e **⭐ Preferita**;
- **un archivio**: una casa esclusa sparisce da Telegram e non torna più, nemmeno quando la stessa casa compare su un altro portale;
- **la ricerca automatica**, ogni giorno all'ora che scegli, e **su richiesta**: scrivi `cerca` nella chat o nel canale e parte subito.

## Installazione

Ti serve [Claude Code](https://claude.com/claude-code) e Python 3.8 o più recente.

1. Scarica la skill nella cartella delle skill personali:

   **Windows (PowerShell)**
   ```powershell
   git clone https://github.com/carellice/ricerca-casa "$env:USERPROFILE\.claude\skills\ricerca-casa"
   ```

   **macOS / Linux**
   ```bash
   git clone https://github.com/carellice/ricerca-casa ~/.claude/skills/ricerca-casa
   ```

2. Riavvia Claude Code e scrivigli, per esempio: *«Aiutami a cercare casa: trilocale a Milano zona Città Studi, massimo 350.000 €»*.

Claude riconosce il sistema operativo e installa tutto in una cartella a tua scelta. Ti fa le domande sui criteri, disegna le zone e ti aiuta a collegare Telegram. Alla fine lancia la prima ricerca e programma quella giornaliera.

Per aggiornare la skill:

```bash
git -C ~/.claude/skills/ricerca-casa pull
```

Poi chiedi a Claude di aggiornare la ricerca casa: il codice viene aggiornato, mentre criteri, archivio e collegamento Telegram restano come sono.

### Cosa serve per farla funzionare bene

- **App desktop di Claude**: serve per la ricerca automatica giornaliera e per il browser integrato, usato per casa.it. Dal terminale la ricerca funziona solo chiedendola a mano.
- **Claude in Chrome**: Chrome aperto con l'estensione Claude collegata. Serve per immobiliare.it e idealista, che bloccano il browser integrato. Senza Chrome quei due siti vengono saltati e ricevi un avviso.
- **Claude Code da terminale** (facoltativo): serve per avviare la ricerca scrivendo `cerca` su Telegram. Va installato e serve l'accesso (`claude`, poi `/login`). La mappa deve restare aperta; parte al massimo una ricerca ogni 30 minuti.
- **Un bot Telegram**: lo crei gratis con @BotFather. Il token lo inserisci tu nel terminale, non passa mai nella chat con Claude.

## Riconfigurare

Chiedi a Claude, per esempio:

- *«Cambia il budget a 280.000 €»*, *«aggiungi la zona Talenti»*, *«rendi obbligatorio l'ascensore»*;
- *«Sposta la ricerca alle 8»*;
- *«Ricominciamo da zero con la ricerca casa»*.

Budget, locali e zone si cambiano anche dalla mappa, con **Salva criteri**.

## Regole che la skill segue sempre

- Niente account, login o contatti con le agenzie: legge solo gli annunci pubblici.
- Sui banner dei cookie rifiuta quelli non necessari.
- Non aggira mai captcha o blocchi: se un sito blocca, lo salta e te lo dice.
- I tuoi dati (criteri, archivio, token) restano in locale, nella cartella della ricerca.

## Limiti

- I portali cambiano: se uno script non trova più nulla, Claude adatta la lettura per quel giorno e te lo segnala.
- La ricerca automatica parte solo se il computer è acceso e l'app di Claude è aperta.
- idealista non mostra la data dell'annuncio, e casa.it mostra solo quella dell'ultimo aggiornamento.
- Telegram lascia cancellare a un bot i propri messaggi di solito solo entro 48 ore. Se escludi una casa più vecchia, il messaggio resta con la scritta "Esclusa".
- Funziona per l'Italia.

## Struttura

```
ricerca-casa/
├── SKILL.md                     # le istruzioni che Claude segue
├── setup.py                     # installa e aggiorna; collega Telegram
├── template/
│   ├── app.py, index.html       # mappa e interfaccia
│   ├── bot.py                   # archivio e Telegram
│   ├── casa_it.js, immobiliare.js, idealista.js   # un lettore per portale
│   ├── tecnocasa.js   # siti delle agenzie Tecnocasa e Tecnorete
│   ├── criteri.esempio.json     # esempio di criteri (Roma Nord)
│   └── prompt_giornaliero.md    # la ricerca delle 7, con i percorsi del tuo computer
└── assets/icon.png
```

## Licenza

MIT — Flavio Ceccarelli
