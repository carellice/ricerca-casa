// Ricerca su idealista.it. Eseguire con javascript_tool di Claude in Chrome (il browser integrato e' bloccato)
// su una pagina qualsiasi di https://www.idealista.it, anteponendo
// `const criteri = <contenuto di criteri.json>;` e `const noti = [<id gia' in case.json>];`
// Ritorna {trovate, scartate}: `trovate` va passato a `python bot.py add`.
// idealista non da' coordinate: la zona si riconosce dal nome del quartiere nel titolo/indirizzo.
// Apre il dettaglio solo dei candidati, per non far scattare il blocco anti-bot.
await (async (criteri, noti) => {
  const { citta, citta_nome, idealista_zone: ZONE_IDEALISTA } = criteri.siti;
  const zoneAttive = criteri.zone.filter(z => z.attiva);
  const zonaDi = txt => zoneAttive.find(z => txt.toLowerCase().includes(z.nome.toLowerCase())
    || (z.nome === 'Casale Nei' && /casal(e)? nei|vigne nuove/i.test(txt)));
  const pausa = () => new Promise(r => setTimeout(r, 800 + Math.random() * 700));
  const leggi = async u => new DOMParser().parseFromString(await (await fetch(u)).text(), 'text/html');
  const LOCALI = { 1: 'monolocali-1', 2: 'bilocali-2', 3: 'trilocali-3', 4: 'quadrilocali-4', 5: '5-locali-o-piu' };
  const loc = Object.keys(LOCALI).filter(n => n >= criteri.locali_min && n <= Math.min(criteri.locali_max, 5)).map(n => LOCALI[n]);
  const filtro = [`con-prezzo_${criteri.budget_max}`, ...loc].join(','); // slug idealista: se cambiano, 0 risultati letti

  const candidati = [], scartate = [];
  for (const z of ZONE_IDEALISTA) {
    for (let p = 1; p <= 5; p++) {
      const d = await leggi(`/vendita-case/${citta}/${z}/${filtro}/` + (p > 1 ? `lista-${p}.htm` : ''));
      const art = [...d.querySelectorAll('article.item[data-element-id]')];
      for (const a of art) {
        const id = 'ideal-' + a.dataset.elementId;
        if (noti.includes(id) || candidati.some(c => c.id === id)) continue;
        const titolo = a.querySelector('a.item-link')?.innerText.trim() || '';
        const prezzo = parseInt((a.querySelector('.item-price')?.innerText || '').replace(/\D/g, '')) || null;
        const det = [...a.querySelectorAll('.item-detail')].map(e => e.innerText).join(' ');
        const mq = parseInt((det.match(/(\d+)\s*m²/) || [])[1]) || null;
        const tags = a.innerText;
        const motivi = [];
        if (!prezzo || prezzo > criteri.budget_max) motivi.push('prezzo ' + prezzo);
        if (mq && mq < criteri.mq_min) motivi.push(mq + ' m²');
        if (/asta|nuda propriet/i.test(tags)) motivi.push('asta/nuda proprietà');
        if (!zonaDi(titolo)) motivi.push('fuori zona');
        if (motivi.length) { scartate.push(id + ': ' + motivi.join(', ')); continue; }
        candidati.push({ id, url: 'https://www.idealista.it' + a.querySelector('a.item-link').getAttribute('href'), titolo, prezzo, mq });
      }
      if (!d.querySelector('.pagination .next')) break;
      await pausa();
    }
  }

  const out = [];
  for (const c of candidati) {
    await pausa();
    const d = await leggi(c.url);
    const feats = [...d.querySelectorAll('.details-property_features li, .details-property-feature-one li, .details-property-feature-two li')].map(e => e.innerText.trim());
    const f = feats.join(' | ');
    const addr = [...d.querySelectorAll('#headerMap li, .header-map-list li')].map(e => e.innerText.trim());
    const desc = d.querySelector('.comment, .adCommentsLanguage')?.innerText || '';
    const locali = parseInt((f.match(/(\d+) locali/) || [])[1]) || null;
    const hasCantina = /cantin/i.test(f + desc);
    const hasPosto = /posto auto|box|garage/i.test(f + desc);
    const hasBalcone = /balcon|terrazz/i.test(f + desc);
    const ascensore = /senza ascensore/i.test(f + desc) ? false : /con ascensore/i.test(f) ? true : null; // null = non indicato
    const stato = (feats.find(x => /stato|ristruttur|nuova costruzione/i.test(x)) || 'n.d.').toLowerCase();
    const zona = zonaDi(c.titolo + ' ' + addr.join(' '));
    const motivi = [];
    if (!locali || locali < criteri.locali_min || locali > criteri.locali_max) motivi.push(locali + ' locali');
    const ob = criteri.obbligatori || [];
    if (ob.includes('cantina') && !hasCantina) motivi.push('senza cantina');
    if (ob.includes('posto_auto') && !hasPosto) motivi.push('senza posto auto');
    if (ob.includes('ristrutturato') && /ristrutturare/.test(stato)) motivi.push('da ristrutturare');
    if (ob.includes('balcone') && !hasBalcone) motivi.push('senza balcone');
    if (ob.includes('ascensore') && ascensore === false) motivi.push('senza ascensore');
    if (/nuda propriet|asta/i.test(desc)) motivi.push('asta/nuda proprietà');
    if (motivi.length) { scartate.push(c.id + ': ' + motivi.join(', ')); continue; }
    out.push({
      id: c.id, url: c.url, fonte: 'idealista.it', titolo: c.titolo.replace(', ' + citta_nome, ''), prezzo: c.prezzo,
      mq: c.mq, locali, zona: zona.nome, indirizzo: addr[0] || '',
      note: ['stato: ' + stato, hasCantina && 'cantina', hasPosto && 'posto auto', hasBalcone && 'balcone/terrazzo', ascensore === true ? 'ascensore' : ascensore === null ? 'ascensore: da verificare' : 'senza ascensore'].filter(Boolean).join(' · ')
    });
  }
  return JSON.stringify({ candidati: candidati.length, trovate: out, scartate });
})(criteri, noti)
