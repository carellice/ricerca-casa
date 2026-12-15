// Ricerca su immobiliare.it. Eseguire con javascript_tool di Claude in Chrome (il browser integrato e' bloccato)
// su una pagina qualsiasi di https://www.immobiliare.it, anteponendo
// `const criteri = <contenuto di criteri.json>;` e `const noti = [<id gia' in case.json>];`
// Ritorna {trovate, scartate}: `trovate` va passato a `python bot.py add`.
// Legge i dati __NEXT_DATA__ delle pagine risultati (stessa origine, niente click).
await (async (criteri, noti) => {
  const zoneAttive = criteri.zone.filter(z => z.attiva);
  const km = (a, b, c, d) => Math.hypot((a - c) * 111, (b - d) * 83);
  // rettangolo che contiene tutte le zone attive + raggio_km di margine
  const R = criteri.raggio_km || 1.2;
  const lats = zoneAttive.map(z => z.lat), lons = zoneAttive.map(z => z.lon);
  const [n, s] = [Math.max(...lats) + R / 111, Math.min(...lats) - R / 111];
  const [e, w] = [Math.max(...lons) + R / 83, Math.min(...lons) - R / 83];
  const vrt = `${n},${w};${n},${e};${s},${e};${s},${w}`;
  const base = `/vendita-case/${criteri.siti.citta}/?prezzoMassimo=${criteri.budget_max}&localiMinimo=${criteri.locali_min}` +
    `&localiMassimo=${criteri.locali_max}&superficieMinima=${criteri.mq_min || ''}&vrt=${vrt}`;

  const risultati = [];
  for (let pag = 1; pag <= 10; pag++) {
    const html = await (await fetch(base + (pag > 1 ? '&pag=' + pag : ''))).text();
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
    if (!m) break;
    const q = JSON.parse(m[1]).props.pageProps.dehydratedState.queries.find(q => q.state.data?.results);
    const res = q?.state.data.results || [];
    risultati.push(...res);
    if (!res.length || risultati.length >= q.state.data.count) break;
  }

  const out = [], scartate = [];
  for (const r of risultati) {
    const re = r.realEstate, p = re.properties?.[0] || {};
    const id = 'immo-' + re.id;
    if (noti.includes(id)) continue;
    const url = r.seo?.url || `https://www.immobiliare.it/annunci/${re.id}/`;
    const prezzo = re.price?.value || null;
    const mq = parseInt(p.surface) || null, locali = parseInt(p.rooms) || null;
    const lat = p.location?.latitude, lon = p.location?.longitude;
    const feat = (p.ga4features || []).join(' ') + ' ' + (p.featureList || []).map(f => f.label).join(' ');
    const desc = (p.description || '') + ' ' + (p.caption || '');
    const hasCantina = /cantin/i.test(feat + desc);
    const hasPosto = !!p.ga4Garage || /posto auto|box|garage/i.test(desc);
    const hasBalcone = /balcon|terrazz/i.test(feat + desc);
    const el = (p.featureList || []).find(f => f.type === 'elevator');
    const ascensore = el ? !/^no/i.test(el.label) : (/senza ascensore/i.test(desc) ? false : null); // null = non indicato
    const daRistr = /da ristrutturare|necessita di (lavori|ristruttura)|da rimodernare/i.test(desc);
    const ristr = /ristrutturat|nuova costruzione|ottimo stato|pronto da abitare|chiavi in mano/i.test(desc) || re.isNew;
    const vicina = lat && zoneAttive.find(z => km(lat, lon, z.lat, z.lon) < (criteri.raggio_km || 1.2));
    const motivi = [];
    if (re.isProjectLike || (re.propertiesCount || 1) > 1) motivi.push('cantiere con piu\' unita\'');
    if (!prezzo || prezzo > criteri.budget_max) motivi.push('prezzo ' + prezzo);
    if (!locali || locali < criteri.locali_min || locali > criteri.locali_max) motivi.push(locali + ' locali');
    if (mq && mq < criteri.mq_min) motivi.push(mq + ' m²');
    if (!vicina) motivi.push('fuori zona');
    if (/nuda propriet|asta giudiziaria|all'asta/i.test(desc + re.title)) motivi.push('nuda proprietà/asta');
    const ob = criteri.obbligatori || [];
    if (ob.includes('cantina') && !hasCantina) motivi.push('senza cantina');
    if (ob.includes('posto_auto') && !hasPosto) motivi.push('senza posto auto');
    if (ob.includes('ristrutturato') && daRistr) motivi.push('da ristrutturare');
    if (ob.includes('balcone') && !hasBalcone) motivi.push('senza balcone');
    if (ob.includes('ascensore') && ascensore === false) motivi.push('senza ascensore');
    if (motivi.length) { scartate.push(id + ': ' + motivi.join(', ')); continue; }
    // la descrizione nella lista e' tagliata: rileggi quella completa del dettaglio (solo dati annuncio, non i testi del sito)
    const dh = await (await fetch(url)).text();
    const dm = dh.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
    const dd = dm ? JSON.parse(dm[1]).props.pageProps.detailData : null;
    const full = dd ? JSON.stringify(dd) : '';
    const creata = dd?.realEstate?.createdAt; // secondi epoch
    if (ob.includes('ristrutturato') && /da ristrutturare|necessita di (lavori|ristruttura|interventi)|da rimodernare|da ammodernare/i.test(full)) {
      scartate.push(id + ': da ristrutturare (dettaglio)'); continue;
    }
    if (/nuda propriet|asta giudiziaria/i.test(full)) { scartate.push(id + ': nuda proprietà/asta (dettaglio)'); continue; }
    const ristrOk = ristr || /ristrutturat|ottimo stato|pronto da abitare|chiavi in mano/i.test(full);
    out.push({
      id, url, fonte: 'immobiliare.it', titolo: re.title.replace(', ' + criteri.siti.citta_nome, ''), prezzo, mq, locali,
      zona: vicina.nome, indirizzo: p.location?.address || '', lat, lon,
      data_annuncio: creata ? 'pubblicato il ' + new Date(creata * 1000).toLocaleDateString('it-IT') : '',
      note: [ristrOk ?'ristrutturato/ottimo stato' : 'stato: da verificare', hasCantina && 'cantina',
             p.ga4Garage || (hasPosto && 'posto auto'), hasBalcone && 'balcone/terrazzo', ascensore === true ? 'ascensore' : ascensore === null ? 'ascensore: da verificare' : 'senza ascensore'].filter(Boolean).join(' · ')
    });
  }
  return JSON.stringify({ letti: risultati.length, trovate: out, scartate });
})(criteri, noti)
