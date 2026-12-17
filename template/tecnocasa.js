// Ricerca sul sito di una singola agenzia Tecnocasa o Tecnorete (es. https://roma185.tecnocasa.it).
// Eseguire con javascript_tool su una pagina del sito dell'agenzia, anteponendo
// `const criteri = <contenuto di criteri.json>;`, `const noti = [<id gia' in case.json>];` e `const agenzia = "<nome>";`
// Ritorna {trovate, scartate}: `trovate` va passato a `python bot.py add`.
// I siti delle agenzie sono separati (romaNNN.tecnocasa.it): fetch() funziona solo sulla stessa origine, quindi uno per volta.
await (async (criteri, noti, agenzia) => {
  const zoneAttive = criteri.zone.filter(z => z.attiva);
  const km = (a, b, c, d) => Math.hypot((a - c) * 111, (b - d) * 83);
  const testo = async u => {
    const d = new DOMParser().parseFromString(await (await fetch(u)).text(), 'text/html');
    d.querySelectorAll('script,style,noscript').forEach(e => e.remove());
    return { d, t: d.body.textContent.replace(/\s+/g, ' ') };
  };

  const links = new Set();
  for (let p = 1; p <= 5; p++) { // 12 annunci per pagina, massimo 5 pagine
    const { d } = await testo('/immobili-in-vendita' + (p > 1 ? '/pag-' + p : ''));
    const prima = links.size;
    d.querySelectorAll('a[href*="-in-vendita-"]').forEach(a => {
      const u = new URL(a.getAttribute('href'), location.origin);
      if (/\/(appartamenti|attici|case|ville)[^/]*-in-vendita-\d+$/.test(u.pathname)) links.add(u.origin + u.pathname);
    });
    if (links.size === prima) break;
  }

  const out = [], scartate = [];
  for (const url of links) {
    const id = 'tecnocasa-' + url.match(/(\d+)$/)[1]; // stesso numero su tecnocasa.it e tecnorete.it
    if (noti.includes(id)) continue;
    const html = await (await fetch(url)).text();
    const { d, t } = await testo(url);
    const car = (t.match(/Caratteristiche Rif\.:(.{0,900}?)Prezzo €/) || [, ''])[1];
    const descr = (t.match(/Descrizione annuncio(.*?)Ogni agenzia ha un proprio titolare/) || [, ''])[1];
    const testa = ((t.match(/Previous Next (.{0,300}?) Stampa PDF/) || [, ''])[1]).split('Previous Next ').pop(); // tecnorete ripete "Torna a Tutti Previous Next" // "Trilocale in vendita Roma, Via ... - Zona € 269.000 3 locali 85 Mq ..."
    const prezzo = parseInt(((t.match(/Prezzo € ([\d.]+)/) || [, ''])[1]).replace(/\./g, '')) || null;
    const mq = parseInt((testa.match(/(\d+) Mq/) || [])[1]) || null;
    const locali = parseInt((testa.match(/(\d+) locali/) || [])[1]) || ({ Bilocale: 2, Trilocale: 3, Quadrilocale: 4 })[(testa.match(/^(\w+)/) || [])[1]] || null;
    const indirizzo = ((testa.match(/Roma, (.+?) - /) || [])[1] || '').trim();
    const geo = html.match(/latitude["']?\s*[:=]\s*["']?(4\d\.\d+)[\s\S]{0,80}?longitude["']?\s*[:=]\s*["']?(1\d\.\d+)/);
    const lat = geo ? +geo[1] : null, lon = geo ? +geo[2] : null;
    const tutto = car + ' ' + descr;
    const hasCantina = /cantin/i.test(tutto);
    const hasPosto = /posto auto|box|garage/i.test(tutto) && !/posto auto[^.]{0,40}non di propriet/i.test(tutto);
    const hasBalcone = /Balconi: [1-9]|Terrazz|balcon|terrazz/i.test(tutto);
    const asc = (car.match(/Ascensore: (Sì|No)/) || [])[1];
    const ascensore = asc ? asc === 'Sì' : (/senza ascensore/i.test(descr) ? false : null); // null = non indicato
    const daRistrutturare = /da ristrutturare|da rimodernare|da riattare/i.test(tutto);
    const vicina = lat && zoneAttive.find(z => km(lat, lon, z.lat, z.lon) < (criteri.raggio_km || 1.2));
    const motivi = [];
    if (!prezzo || prezzo > criteri.budget_max) motivi.push('prezzo ' + prezzo);
    if (!locali || locali < criteri.locali_min || locali > criteri.locali_max) motivi.push(locali + ' locali');
    if (mq && mq < criteri.mq_min) motivi.push(mq + ' m²');
    if (!vicina) motivi.push('fuori zona');
    if (/nuda propriet/i.test(descr)) motivi.push('nuda proprietà');
    const ob = criteri.obbligatori || [];
    if (ob.includes('cantina') && !hasCantina) motivi.push('senza cantina');
    if (ob.includes('posto_auto') && !hasPosto) motivi.push('senza posto auto');
    if (ob.includes('ristrutturato') && daRistrutturare) motivi.push('da ristrutturare');
    if (ob.includes('balcone') && !hasBalcone) motivi.push('senza balcone');
    if (ob.includes('ascensore') && ascensore === false) motivi.push('senza ascensore');
    if (motivi.length) { scartate.push(id + ': ' + motivi.join(', ')); continue; }
    out.push({
      id, url, fonte: agenzia, titolo: (testa.match(/^(.+?) in vendita/) || [, 'Casa'])[1] + (indirizzo ? ' in ' + indirizzo : ''),
      prezzo, mq, locali, zona: vicina.nome, indirizzo, lat, lon, data_annuncio: '',
      note: [hasCantina && 'cantina', hasPosto && 'posto auto', hasBalcone && 'balcone/terrazzo', ascensore === true ? 'ascensore' : ascensore === null ? 'ascensore: da verificare' : 'senza ascensore', 'stato: verificare dalla descrizione'].filter(Boolean).join(' · ')
    });
  }
  return JSON.stringify({ trovate: out, scartate, letti: links.size });
})(criteri, noti, agenzia)
