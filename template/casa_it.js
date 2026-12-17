// Ricerca su casa.it. Eseguire con javascript_tool su una pagina qualsiasi di https://www.casa.it,
// anteponendo `const criteri = <contenuto di criteri.json>;` e `const noti = [<id gia' in case.json>];`
// Ritorna {trovate, scartate}: `trovate` va passato a `python bot.py add`.
// Legge risultati e annunci con fetch(): stessa origine, niente click.
await (async (criteri, noti) => {
  const { citta, citta_nome, casait_zone: ZONE_CASAIT } = criteri.siti; // pagine zona di casa.it che coprono le zone dell'utente
  const zoneAttive = criteri.zone.filter(z => z.attiva);
  const km = (a, b, c, d) => Math.hypot((a - c) * 111, (b - d) * 83);
  const leggi = async u => new DOMParser().parseFromString(await (await fetch(u)).text(), 'text/html');
  // casa.it risponde 403 con captcha (AWS WAF) alle letture da script: in quel caso il sito si salta, non si aggira
  const prova = await fetch(`/vendita/residenziale/${citta}/${ZONE_CASAIT[0]}/`);
  if (prova.status === 403 || /captcha/i.test(prova.headers.get('x-amzn-waf-action') || '')) return JSON.stringify({ bloccato: true, trovate: [], scartate: [] });

  const links = new Set();
  for (const z of ZONE_CASAIT) {
    // casa.it reindirizza la pagina zona su /srp?...&q=<zona>; il filtro locali va aggiunto dopo
    const srp = (await fetch(`/vendita/residenziale/${citta}/${z}/?priceMax=${criteri.budget_max}`)).url;
    const r = `${srp}&rooms=${criteri.locali_min}-${criteri.locali_max}`;
    for (let p = 1; p <= 5; p++) { // massimo 5 pagine per zona
      const doc = await leggi(r + (p > 1 ? '&page=' + p : ''));
      const nuovi = [...doc.querySelectorAll('a[href*="/immobili/"]')].map(a => new URL(a.getAttribute('href'), location.origin).href.split('?')[0]);
      const prima = links.size; nuovi.forEach(l => links.add(l));
      if (links.size === prima) break;
    }
  }

  const out = [], scartate = [];
  for (const url of links) {
    const id = 'casait-' + (url.match(/immobili\/(\d+)/) || [])[1];
    if (noti.includes(id)) continue;
    const html = await (await fetch(url)).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const t = doc.body.innerText.replace(/\s+/g, ' ');
    const car = (t.match(/Caratteristiche(.{0,700}?)Costi e disponibilit/) || [, ''])[1];
    const descr = t.slice(0, t.indexOf('Caratteristiche'));
    const num = re => { const m = car.match(re); return m ? parseInt(m[1].replace(/\./g, '')) : null; };
    const prezzo = parseInt(((t.match(/Prezzo\s*€\s*([\d.]+)/) || [, ''])[1]).replace(/\./g, '')) || null;
    const mq = num(/Superficie\s*(\d+)\s*m²/), locali = num(/Locali\s*(\d+)/);
    const cond = ((car.match(/Condizioni immobile\s*(.+?)(?=Anno di costruzione|Riscaldamento|Classe|Aria|$)/) || [, ''])[1]).trim().toLowerCase();
    const hasCantina = /cantin/i.test(car) || /cantin/i.test(descr);
    const hasPosto = /posto auto|box/i.test(car) || /posto auto|box auto|garage/i.test(descr);
    const hasBalcone = /balcon|terrazz/i.test(car + descr);
    const asc = (car.match(/Ascensore\s*(sì|si|no)/i) || [])[1];
    const ascensore = asc ? !/no/i.test(asc) : (/senza ascensore/i.test(descr) ? false : null); // null = non indicato
    const geo = html.match(/"lat(?:itude)?":\s*"?(4\d\.\d+)"?,\s*"(?:lng|lon|longitude)":\s*"?(1\d\.\d+)/);
    const lat = geo ? +geo[1] : null, lon = geo ? +geo[2] : null;
    const agg = (t.match(/Data ultimo aggiornamento (\d{1,2} \S+ \d{4})/) || [])[1]; // casa.it non mostra la data di pubblicazione
    const titolo = doc.querySelector('h1')?.innerText.trim() || 'Casa';
    const vicina = lat && zoneAttive.find(z => km(lat, lon, z.lat, z.lon) < (criteri.raggio_km || 1.2));
    const motivi = [];
    if (!prezzo || prezzo > criteri.budget_max) motivi.push('prezzo ' + prezzo);
    if (!locali || locali < criteri.locali_min || locali > criteri.locali_max) motivi.push(locali + ' locali');
    if (mq && mq < criteri.mq_min) motivi.push(mq + ' m²');
    if (!vicina) motivi.push('fuori zona');
    if (/nuda propriet/i.test(descr)) motivi.push('nuda proprietà');
    if (/asta|all'incanto/i.test(titolo)) motivi.push('asta');
    const ob = criteri.obbligatori || [];
    if (ob.includes('cantina') && !hasCantina) motivi.push('senza cantina');
    if (ob.includes('posto_auto') && !hasPosto) motivi.push('senza posto auto');
    if (ob.includes('ristrutturato') && /ristrutturare|discret/.test(cond)) motivi.push('stato: ' + cond);
    if (ob.includes('balcone') && !hasBalcone) motivi.push('senza balcone');
    if (ob.includes('ascensore') && ascensore === false) motivi.push('senza ascensore');
    if (motivi.length) { scartate.push(id + ': ' + motivi.join(', ')); continue; }
    out.push({
      id, url, fonte: 'casa.it', titolo: titolo.replace(/ in Vendita in /, ' in ').replace(' a ' + citta_nome, ''),
      prezzo, mq, locali, zona: vicina.nome, indirizzo: (titolo.match(/ in (Via|Viale|Piazza|Largo|Lungo|Circonvallazione).*?(?= a |$)/) || [''])[0].replace(/^ in /, ''),
      lat, lon, data_annuncio: agg ? 'aggiornato il ' + agg : '',
      note: ['stato: ' + (cond || 'n.d.'), hasCantina && 'cantina', hasPosto && 'posto auto', hasBalcone && 'balcone/terrazzo', ascensore === true ? 'ascensore' : ascensore === null ? 'ascensore: da verificare' : 'senza ascensore'].filter(Boolean).join(' · ')
    });
  }
  return JSON.stringify({ trovate: out, scartate });
})(criteri, noti)
