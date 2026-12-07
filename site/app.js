{
// ================= Utilidades =================
const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const front = (n) => n.split(' // ')[0];
const online = () => navigator.onLine !== false;
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2200); }

function manaHTML(s) {
  return String(s || '').replace(/\{([^}]+)\}/g, (_, v) => {
    v = v.toUpperCase();
    let cl = 'N', lab = v;
    if (/^[WUBRGC]$/.test(v)) cl = v;
    else if (v.includes('/')) { const col = v.match(/[WUBRG]/g) || []; cl = col.length > 1 ? 'H' : (col[0] || 'N'); lab = v.replace(/\//g, ''); if (v.endsWith('/P')) lab = v[0] + 'φ'; }
    if (v === 'T') lab = '↷';
    if (v === 'Q') lab = '↶';
    return `<span class="m ${cl}" aria-label="${esc(v)}">${esc(lab)}</span>`;
  });
}
const textHTML = (s) => manaHTML(esc(s));
const imgURL = (n) => `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(front(n))}&format=image&version=normal`;
function frameHTML(c) {
  return `<div class="frame"><div class="fn"><span>${esc(c.n)}</span><span class="mana">${manaHTML(c.m)}</span></div><div class="fa">Imagen disponible con internet</div><div class="ft">${esc(c.t)}</div><div class="fx">${textHTML(c.x)}</div></div>`;
}
function cardPic(c, photo) {
  if (photo) return `<img class="photo" src="${esc(photo)}" alt="Foto escaneada de ${esc(c.n)}">`;
  if (!online()) return frameHTML(c);
  return `<img src="${esc(imgURL(c.n))}" data-fb="${esc(c.n)}" alt="${esc(c.n)}" loading="lazy">`;
}
document.addEventListener('error', (e) => {
  const im = e.target;
  if (im.tagName === 'IMG' && im.dataset.fb) { const c = DB.get(im.dataset.fb); if (c) { const d = document.createElement('div'); d.innerHTML = frameHTML(c); im.replaceWith(d.firstChild); } }
}, true);
const edhrec = (n) => 'https://edhrec.com/cards/' + front(n).toLowerCase().replace(/[^a-z0-9 -]/g, '').trim().replace(/\s+/g, '-');
const scryfall = (n) => 'https://scryfall.com/search?q=' + encodeURIComponent('!"' + n + '"');
const claudeLink = (n) => 'https://claude.ai/new?q=' + encodeURIComponent(`Soy jugador de Magic: The Gathering. ¿Con qué cartas hace buena sinergia "${n}"? Explícame en español las combinaciones y en qué tipo de mazo brilla.`);

// ================= Base de datos =================
const DB = {
  cards: [], decks: [], meta: null, byKey: new Map(), keys: [], keyCard: [], grams: new Map(), gramN: [], deckIdx: new Map(),
  get(n) { const i = this.byKey.get(norm(n)); return i == null ? null : this.cards[i]; },
};
const gramsOf = (k) => { const s = ' ' + k + ' ', out = new Set(); for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2)); return out; };

async function fetchJSON(url, label) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(label + ': ' + r.status);
  if (!r.body || !r.body.getReader) return r.json();
  const rd = r.body.getReader(), parts = [];
  let got = 0;
  const total = +r.headers.get('content-length') || 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value); got += value.length;
    $('#loadText') && ($('#loadText').textContent = `${label}: ${(got / 1048576).toFixed(1)} MB`);
    if (total && $('#loadBar')) $('#loadBar').style.width = Math.min(100, (got / total) * 100) + '%';
  }
  const buf = new Uint8Array(got); let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}

async function loadDB() {
  let meta;
  try { meta = await (await fetch('data/meta.json', { cache: 'no-cache' })).json(); } catch (e) { meta = null; }
  const v = meta ? '?v=' + encodeURIComponent(meta.version) : '';
  const cj = await fetchJSON('data/cards.json' + v, 'Cartas');
  const dj = await fetchJSON('data/decks.json' + v, 'Precons');
  DB.meta = meta || { version: cj.version, cards: cj.cards.length, decks: dj.decks.length };
  DB.cards = cj.cards; DB.decks = dj.decks;
  $('#loadText') && ($('#loadText').textContent = 'Preparando índice…');
  await new Promise((r) => setTimeout(r, 20));
  const addKey = (k, i) => {
    if (!k || DB.byKey.has(k)) return;
    DB.byKey.set(k, i);
    const e = DB.keys.length; DB.keys.push(k); DB.keyCard.push(i);
    const g = gramsOf(k); DB.gramN.push(g.size);
    for (const x of g) { let a = DB.grams.get(x); if (!a) DB.grams.set(x, (a = [])); a.push(e); }
  };
  DB.cards.forEach((c, i) => {
    c.k = c.k || []; c.ty = c.ty || []; c.st = c.st || []; c.ci = c.ci || '';
    addKey(norm(c.n), i);
    if (c.n.includes(' // ')) addKey(norm(front(c.n)), i);
    if (c.es) { addKey(norm(c.es), i); if (c.es.includes(' // ')) addKey(norm(front(c.es)), i); }
  });
  DB.decks.forEach((d, di) => {
    for (const [n] of [...(d.cmd || []), ...d.main, ...(d.side || [])]) {
      const c = DB.get(n); const key = c ? c.n : n;
      let a = DB.deckIdx.get(key); if (!a) DB.deckIdx.set(key, (a = []));
      if (a[a.length - 1] !== di) a.push(di);
    }
  });
}

// Búsqueda difusa por bigramas (tolera errores de lectura)
function fuzzy(q, lim = 8) {
  const k = norm(q); if (k.length < 2) return [];
  const g = gramsOf(k), cnt = new Map();
  for (const x of g) { const a = DB.grams.get(x); if (a) for (const e of a) cnt.set(e, (cnt.get(e) || 0) + 1); }
  const out = [];
  for (const [e, s] of cnt) { const sc = (2 * s) / (g.size + DB.gramN[e]); if (sc > 0.35) out.push([e, sc]); }
  out.sort((a, b) => b[1] - a[1]);
  const seen = new Set(), res = [];
  for (const [e, sc] of out) { const i = DB.keyCard[e]; if (seen.has(i)) continue; seen.add(i); res.push({ c: DB.cards[i], sc }); if (res.length >= lim) break; }
  return res;
}
function search(q, lim = 40) {
  const k = norm(q); if (!k) return [];
  const res = [], seen = new Set();
  const push = (i) => { if (!seen.has(i)) { seen.add(i); res.push(DB.cards[i]); } };
  for (let e = 0; e < DB.keys.length && res.length < lim; e++) if (DB.keys[e].startsWith(k)) push(DB.keyCard[e]);
  for (let e = 0; e < DB.keys.length && res.length < lim; e++) if (DB.keys[e].includes(' ' + k) || (k.length > 3 && DB.keys[e].includes(k))) push(DB.keyCard[e]);
  if (res.length < 8 && k.length > 2) for (const f of fuzzy(k, 10)) push(DB.cards.indexOf(f.c));
  return res.slice(0, lim);
}

// ================= OCR offline =================
let worker = null;
async function getWorker(onp) {
  if (worker) return worker;
  const base = new URL('vendor/tesseract/', location.href).href;
  worker = await Tesseract.createWorker('eng', 1, {
    workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', gzip: true, workerBlobURL: false,
    logger: (m) => onp && m.progress != null && onp(m.status, m.progress),
  });
  return worker;
}
function prepImage(file) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 2000 / Math.max(im.width, im.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
      const x = cv.getContext('2d'); x.drawImage(im, 0, 0, cv.width, cv.height);
      const th = document.createElement('canvas'); const tk = 300 / Math.max(cv.width, cv.height);
      th.width = Math.round(cv.width * tk); th.height = Math.round(cv.height * tk); th.getContext('2d').drawImage(cv, 0, 0, th.width, th.height);
      const photo = cv.toDataURL('image/jpeg', 0.85), thumb = th.toDataURL('image/jpeg', 0.7);
      // escala de grises con contraste estirado para el OCR
      const d = x.getImageData(0, 0, cv.width, cv.height), p = d.data; let lo = 255, hi = 0;
      for (let i = 0; i < p.length; i += 4) { const g = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]; p[i] = g; if (g < lo) lo = g; if (g > hi) hi = g; }
      const r = 255 / Math.max(1, hi - lo);
      for (let i = 0; i < p.length; i += 4) { const g = (p[i] - lo) * r; p[i] = p[i + 1] = p[i + 2] = g; }
      x.putImageData(d, 0, 0);
      URL.revokeObjectURL(im.src);
      res({ canvas: cv, photo, thumb });
    };
    im.onerror = rej; im.src = URL.createObjectURL(file);
  });
}
const words = (s) => new Set(norm(s).split(' ').filter((w) => w.length > 3));
function identify(ocr, H) {
  const lines = (ocr.lines && ocr.lines.length ? ocr.lines.map((l) => ({ t: l.text, y: l.bbox ? l.bbox.y0 / H : 0.5 })) : (ocr.text || '').split('\n').map((t, i, a) => ({ t, y: i / a.length })))
    .map((l) => ({ ...l, t: l.t.replace(/[^\p{L}\p{N} ',\-]/gu, ' ').replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.t.length >= 3 && l.t.length <= 45);
  const all = words(ocr.text || lines.map((l) => l.t).join(' '));
  const agg = new Map();
  for (const l of lines) for (const { c, sc } of fuzzy(l.t, 4)) {
    const s = sc * (1 + 0.12 * (1 - l.y)) * (norm(l.t).length < 7 ? 0.7 : 1);
    const a = agg.get(c) || { c, best: 0, occ: 0 };
    a.best = Math.max(a.best, s); if (sc > 0.7) a.occ++;
    agg.set(c, a);
  }
  const out = [...agg.values()].map((a) => {
    const tw = words(((a.c.x || '') + ' ' + (a.c.xe || '')).replace(/\([^)]*\)/g, ' ') + ' ' + a.c.t);
    let hit = 0; for (const w of tw) if (all.has(w)) hit++;
    const overlap = tw.size ? hit / tw.size : 0;
    const kwName = window.GLOSARIO[a.c.n.toLowerCase()] || window.TERMINOS.some((t) => t[1].toLowerCase() === a.c.n.toLowerCase()) ? 0.4 : 0;
    return { c: a.c, score: a.best + 0.35 * overlap + 0.06 * Math.max(0, a.occ - 1) - kwName };
  }).sort((p, q) => q.score - p.score);
  return out.slice(0, 6);
}

// ================= Estado y navegación =================
let scan = null; // { photo, thumb, name, cands, text }
const opts = store.get('opts', { colores: true, commander: true });
function setTop(title, back) { $('#title').textContent = title; $('#back').hidden = !back; document.title = title; }
$('#back').addEventListener('click', () => history.length > 1 ? history.back() : (location.hash = '#scan'));
function tab(t) { document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === t)); }
function go(h) { location.hash = h; }

function route() {
  if (!DB.cards.length) return;
  const h = decodeURIComponent(location.hash.slice(1) || 'scan');
  const [r, ...rest] = h.split('/'); const arg = rest.join('/');
  window.scrollTo(0, 0);
  if (window.Coach && window.Coach.route(r, arg)) return;
  if (r === 'card') return cardView(arg);
  if (r === 'syn') return synView(arg);
  if (r === 'deck') return deckView(arg);
  if (r === 'search') return searchView(arg);
  if (r === 'precons') return preconsView();
  return scanView();
}
window.addEventListener('hashchange', route);

// ================= Vista: Escanear =================
function scanView() {
  setTop('Escáner MTG', false); tab('scan');
  const rec = store.get('recientes', []);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  view.innerHTML = `
    ${DB.meta.sample ? '<div class="warn">Estás viendo datos de muestra (31 cartas). Al publicar la app se descarga la base completa de MTGJSON.</div>' : ''}
    <section class="scanhero">
      <svg viewBox="0 0 92 124" aria-hidden="true"><rect x="10" y="6" width="72" height="104" rx="7" fill="#25212a" stroke="#d2a04a" stroke-width="3"/><rect x="18" y="16" width="56" height="9" rx="2" fill="#d2a04a" opacity=".7"/><rect x="18" y="30" width="56" height="36" rx="2" fill="#d2a04a" opacity=".22"/><rect x="18" y="72" width="56" height="5" rx="1" fill="#d2a04a" opacity=".5"/><rect x="18" y="82" width="44" height="3" fill="#d2a04a" opacity=".35"/><rect x="18" y="89" width="50" height="3" fill="#d2a04a" opacity=".35"/><path d="M2 20V4h16M74 4h16v16M90 104v16H74M18 120H2v-16" fill="none" stroke="#f0c873" stroke-width="3"/></svg>
      <h2>Escanea una carta</h2>
      <p>Toma la foto de frente con buena luz y el nombre de la carta legible. Funciona sin internet.</p>
      <button id="shoot">Tomar foto o elegir imagen</button>
    </section>
    <div id="scanOut"></div>
    ${rec.length ? `<section class="sec"><h2>Escaneos recientes</h2><div class="rec">${rec.map((r) => `<a href="#card/${encodeURIComponent(r.n)}">${r.img && /^data:image\//.test(r.img) ? `<img src="${esc(r.img)}" alt="">` : '<span class="ph"></span>'}${esc(r.n)}</a>`).join('')}</div></section>` : ''}
    ${standalone ? '' : '<p class="meta">Para tenerla como app y usarla sin internet: en Safari toca Compartir y luego "Agregar a inicio".</p>'}
    <p class="meta">${DB.meta.cards.toLocaleString('es-CR')} cartas y ${DB.meta.decks.toLocaleString('es-CR')} precons en el teléfono${DB.meta.built ? ' · actualizado ' + esc(DB.meta.built.slice(0, 10)) : ''}.</p>`;
  $('#shoot').addEventListener('click', () => $('#file').click());
  if (scan && scan.cands) showCands();
}
$('#file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (!location.hash.startsWith('#scan') && location.hash) { go('#scan'); await new Promise((r) => setTimeout(r, 50)); }
  const out = () => $('#scanOut');
  const st = (t, err) => out() && (out().innerHTML = `<div class="status">${err ? '' : '<div class="spin"></div>'}<div class="${err ? 'err' : ''}">${esc(t)}</div></div>`);
  try {
    st('Preparando la foto…');
    const im = await prepImage(f);
    st('Cargando el lector de texto (la primera vez tarda unos segundos)…');
    const w = await getWorker((s, p) => /recogniz/.test(s) && st(`Leyendo la carta… ${Math.round(p * 100)}%`));
    st('Leyendo la carta…');
    const { data } = await w.recognize(im.canvas);
    const cands = identify(data, im.canvas.height);
    scan = { photo: im.photo, thumb: im.thumb, cands, text: (data.text || '').trim() };
    if (cands[0] && cands[0].score >= 0.85 && (!cands[1] || cands[0].score - cands[1].score > 0.15)) return pick(cands[0].c.n);
    showCands();
  } catch (err) {
    console.error(err);
    st('No pude leer la foto. Intenta otra vez con más luz o busca la carta por nombre.', true);
  }
});
function showCands() {
  const o = $('#scanOut'); if (!o || !scan) return;
  const c = scan.cands;
  o.innerHTML = `<div class="cands"><img src="${esc(scan.photo)}" alt="Tu foto"><div>
    <h3>${c.length ? '¿Cuál de estas es?' : 'No reconocí el nombre'}</h3>
    <div class="list">${c.map((x) => `<a class="row" href="#" data-pick="${esc(x.c.n)}"><b>${esc(x.c.n)}</b><span class="mana">${manaHTML(x.c.m)}</span><small>${esc(x.c.es ? x.c.es + ' · ' : '')}${esc(x.c.t)}</small></a>`).join('')}</div>
    <div class="acts"><a class="btn ghost" href="#search">Buscar a mano</a></div>
    ${scan.text ? `<p class="ocr">Texto leído: ${esc(scan.text.slice(0, 160))}</p>` : ''}</div></div>`;
  o.querySelectorAll('[data-pick]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); pick(a.dataset.pick); }));
}
function pick(n) {
  scan.name = n; scan.cands = null;
  const rec = store.get('recientes', []).filter((r) => r.n !== n);
  rec.unshift({ n, img: scan.thumb, t: Date.now() });
  store.set('recientes', rec.slice(0, 12));
  go('#card/' + encodeURIComponent(n));
}

// ================= Vista: Carta =================
function cardView(n) {
  const c = DB.get(n);
  if (!c) { setTop('No encontrada', true); view.innerHTML = `<p>No encontré "${esc(n)}" en la base de datos.</p>`; return; }
  setTop(c.n, true); tab('');
  const photo = scan && scan.name === c.n ? scan.photo : (store.get('recientes', []).find((r) => r.n === c.n) || {}).img;
  const pt = c.p != null ? `${c.p}/${c.r}` : c.l != null ? 'Lealtad ' + c.l : c.df != null ? 'Defensa ' + c.df : '';
  const kws = [...new Set(c.k.map((k) => k.toLowerCase()))];
  const tips = kws.map((k) => {
    const g = window.GLOSARIO[k];
    return g ? `<div class="tip"><div class="ic">${esc(g[0][0])}</div><div><h3>${esc(g[0])}<small>${esc(k)}</small></h3><p>${textHTML(g[1])}</p></div></div>`
      : `<div class="tip"><div class="ic">${esc(k[0].toUpperCase())}</div><div><h3>${esc(k[0].toUpperCase() + k.slice(1))}</h3><p>Palabra clave de Magic. ${online() ? `<a href="https://mtg.fandom.com/wiki/${encodeURIComponent(k.replace(/ /g, '_'))}">Ver la regla completa</a>` : 'Consulta la regla completa cuando tengas internet.'}</p></div></div>`;
  });
  const covered = new Set(kws.map((k) => (window.GLOSARIO[k] || [k])[0]));
  for (const [re, nom, def] of window.TERMINOS) if (re.test(c.x) && !covered.has(nom)) tips.push(`<div class="tip term"><div class="ic">?</div><div><h3>${esc(nom)}</h3><p>${textHTML(def)}</p></div></div>`);
  const dk = DB.deckIdx.get(c.n) || [];
  const hasEs = !!c.xe;
  view.innerHTML = `<div class="card">
    <button class="pic" id="pic" aria-label="Ver sinergias">${cardPic(c, photo)}<span class="hint">Toca para ver sinergias</span></button>
    <div class="info">
      <h2>${esc(c.n)}</h2>
      <div class="sub"><span class="mana">${manaHTML(c.m)}</span>${c.es ? `<span>${esc(c.es)}</span>` : ''}<span>Valor de maná ${esc(c.mv)}</span></div>
      <div class="oracle"><div class="ty"><span id="ty">${esc(hasEs && c.te ? c.te : c.t)}</span><span>${esc(pt)}</span></div>
        <p class="tx" id="tx">${textHTML(hasEs ? c.xe : c.x) || '<i>Sin texto de reglas.</i>'}</p>
        ${hasEs ? '<div class="tg"><button aria-pressed="true" data-l="es">Español</button><button aria-pressed="false" data-l="en">Inglés (Oracle oficial)</button></div>' : ''}</div>
      ${tips.length ? `<div class="tips">${tips.join('')}</div>` : '<p class="meta">Esta carta no tiene palabras clave.</p>'}
      <div class="acts"><a class="btn" href="#syn/${encodeURIComponent(c.n)}">Ver sinergias</a>${online() ? `<a class="btn ghost" href="${esc(scryfall(c.n))}">Scryfall</a>` : ''}</div>${window.Coach.addToDeckHTML(c.n)}
    </div></div>
    <section class="sec"><h2>Viene en ${dk.length ? dk.length + ' precon' + (dk.length > 1 ? 's' : '') : 'ningún precon'}</h2>
      <div class="list">${dk.slice(0, 40).map((i) => deckRow(DB.decks[i])).join('')}</div></section>`;
  $('#pic').addEventListener('click', () => go('#syn/' + encodeURIComponent(c.n)));
  window.Coach.bindAddToDeck(c.n);
  view.querySelectorAll('.tg button').forEach((b) => b.addEventListener('click', () => {
    const es = b.dataset.l === 'es';
    view.querySelectorAll('.tg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('#tx').innerHTML = textHTML(es ? c.xe : c.x); $('#ty').textContent = es && c.te ? c.te : c.t;
  }));
}

// ================= Vista: Sinergias =================
function synView(n) {
  const c = DB.get(n); if (!c) return cardView(n);
  setTop('Sinergias', true); tab('');
  view.innerHTML = `<div class="mini"><a href="#card/${encodeURIComponent(c.n)}">${online() ? `<img src="${esc(imgURL(c.n))}" alt="" data-fb="">` : ''}</a><div><h2>${esc(c.n)}</h2><span class="mana">${manaHTML(c.m)}</span> <span class="meta">${esc(c.t)}</span></div></div>
    <div class="chips"><button aria-pressed="${opts.colores}" data-o="colores">Solo sus colores</button><button aria-pressed="${opts.commander}" data-o="commander">Legal en Commander</button></div>
    <div id="grps"><div class="status"><div class="spin"></div>Buscando combinaciones…</div></div>
    <section class="sec"><h2>Más ideas con internet</h2><div class="acts"><a class="btn ghost" href="${esc(edhrec(c.n))}">EDHREC</a><a class="btn ghost" href="${esc(claudeLink(c.n))}">Preguntar a Claude</a></div></section>`;
  view.querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => { opts[b.dataset.o] = !opts[b.dataset.o]; store.set('opts', opts); synView(n); }));
  setTimeout(() => {
    const g = window.Sinergias.sinergias(c, DB.cards, opts);
    $('#grps').innerHTML = g.length ? g.map((x) => `<section class="grp"><h3>${esc(x.label)}</h3><p>${esc(x.nota || x.por)}${x.total > x.cartas.length ? ` · ${x.total} cartas en total, aquí las más jugadas` : ''}</p>
      <div class="list">${x.cartas.map((p) => `<a class="row" href="#card/${encodeURIComponent(p.n)}"><b>${esc(p.n)}</b><span class="mana">${manaHTML(p.m)}</span><small>${esc(p.t)}</small></a>`).join('')}</div></section>`).join('')
      : '<p class="meta">No encontré sinergias claras con estos filtros. Prueba quitando "Solo sus colores".</p>';
  }, 30);
}

// ================= Vista: Buscar =================
function searchView(q) {
  setTop('Buscar carta', false); tab('search');
  view.innerHTML = `<input id="q" type="search" placeholder="Nombre en inglés o español" autocomplete="off" autocapitalize="off" value="${esc(q || '')}"><div class="list" id="res" style="margin-top:12px"></div>`;
  const inp = $('#q'), res = $('#res');
  const run = () => { const r = search(inp.value); res.innerHTML = inp.value.trim() && !r.length ? '<p class="meta">Sin resultados.</p>' : r.map((c) => `<a class="row" href="#card/${encodeURIComponent(c.n)}"><b>${esc(c.n)}</b><span class="mana">${manaHTML(c.m)}</span><small>${esc(c.es ? c.es + ' · ' : '')}${esc(c.t)}</small></a>`).join(''); };
  inp.addEventListener('input', run); run();
  if (!q) inp.focus();
}

// ================= Vista: Precons =================
const TIPOS = { 'Commander Deck': 'Commander', 'Starter Deck': 'Inicio', 'Theme Deck': 'Temático', 'Planeswalker Deck': 'Planeswalker', 'Intro Pack': 'Intro Pack', 'Challenger Deck': 'Challenger', 'Duel Deck': 'Duel Deck', 'Event Deck': 'Evento', 'Brawl Deck': 'Brawl', 'Welcome Deck': 'Bienvenida', 'Clash Pack': 'Clash Pack', 'Game Night Deck': 'Game Night', 'Box Set': 'Caja', 'Secret Lair Drop': 'Secret Lair', 'Guild Kit': 'Kit de gremio', 'Jumpstart': 'Jumpstart', 'Arena Starter Deck': 'Inicio de Arena', 'MTGO Theme Deck': 'Temático de MTGO', 'Archenemy Deck': 'Archenemy', 'Planechase Deck': 'Planechase', 'Premium Deck': 'Premium', 'Advanced Deck': 'Avanzado', 'Starter Kit': 'Kit de inicio' };
const tipoES = (t) => TIPOS[t] || t || 'Otro';
const deckRow = (d) => `<a class="row" href="#deck/${encodeURIComponent(d.id)}"><b>${esc(d.n)}</b><span class="score">${esc((d.d || '').slice(0, 4))}</span><small>${esc(tipoES(d.t))} · ${esc(d.s)} · ${deckCount(d)} cartas${d.cmd ? ' · Comandante: ' + esc(d.cmd.map((x) => x[0]).join(' y ')) : ''}</small></a>`;
const deckCount = (d) => [...(d.cmd || []), ...d.main].reduce((s, x) => s + x[1], 0);
let pf = store.get('pf', { q: '', t: 'Commander Deck' });
function preconsView() {
  setTop('Mazos precon', false); tab('precons');
  const tipos = [...new Set(DB.decks.map((d) => d.t))].sort((a, b) => DB.decks.filter((d) => d.t === b).length - DB.decks.filter((d) => d.t === a).length);
  if (pf.t && !tipos.includes(pf.t)) pf.t = '';
  view.innerHTML = window.Coach.segHTML('p') + `<div class="filters"><input id="pq" type="search" placeholder="Buscar mazo, edición o comandante" value="${esc(pf.q)}"><select id="pt"><option value="">Todos los tipos</option>${tipos.map((t) => `<option value="${esc(t)}"${t === pf.t ? ' selected' : ''}>${esc(tipoES(t))}</option>`).join('')}</select></div><p class="meta" id="pn" style="margin:0 0 10px"></p><div class="list" id="pl"></div><div class="acts" id="pm"></div>`;
  let lim = 80;
  const run = () => {
    const k = norm(pf.q);
    const r = DB.decks.filter((d) => (!pf.t || d.t === pf.t) && (!k || norm(d.n + ' ' + d.s + ' ' + (d.cmd || []).map((x) => x[0]).join(' ')).includes(k)));
    $('#pn').textContent = r.length.toLocaleString('es-CR') + ' mazos';
    $('#pl').innerHTML = r.slice(0, lim).map(deckRow).join('');
    $('#pm').innerHTML = r.length > lim ? '<button class="ghost" id="more">Mostrar más</button>' : '';
    $('#more') && $('#more').addEventListener('click', () => { lim += 120; run(); });
  };
  $('#pq').addEventListener('input', (e) => { pf.q = e.target.value; lim = 80; store.set('pf', pf); run(); });
  $('#pt').addEventListener('change', (e) => { pf.t = e.target.value; lim = 80; store.set('pf', pf); run(); });
  run();
}
const GRUPOS = [['Creature', 'Criaturas'], ['Planeswalker', 'Planeswalkers'], ['Battle', 'Batallas'], ['Instant', 'Instantáneos'], ['Sorcery', 'Conjuros'], ['Artifact', 'Artefactos'], ['Enchantment', 'Encantamientos'], ['Land', 'Tierras']];
function deckView(id) {
  const d = DB.decks.find((x) => x.id === id);
  if (!d) { setTop('Mazo', true); view.innerHTML = '<p>No encontré ese mazo.</p>'; return; }
  setTop(d.n, true); tab('precons');
  const look = (n) => DB.get(n);
  const groups = GRUPOS.map(([t, l]) => [l, []]); const otros = [];
  const curve = new Array(8).fill(0); const ci = new Set();
  for (const [n, q] of d.main) {
    const c = look(n);
    if (c) { c.ci.split('').forEach((x) => ci.add(x)); }
    const gi = c ? GRUPOS.findIndex(([t]) => c.ty.includes(t)) : -1;
    (gi < 0 ? otros : groups[gi][1]).push([n, q, c]);
    if (c && !c.ty.includes('Land')) curve[Math.min(7, Math.floor(c.mv))] += q;
  }
  (d.cmd || []).forEach(([n]) => { const c = look(n); c && c.ci.split('').forEach((x) => ci.add(x)); });
  if (otros.length) groups.push(['Otras', otros]);
  const max = Math.max(1, ...curve);
  const rowC = ([n, q, c]) => `<a class="row" href="#card/${encodeURIComponent(c ? c.n : n)}"><span class="q">${q}</span><b>${esc(n)}</b><span class="mana">${c ? manaHTML(c.m) : ''}</span></a>`;
  const order = 'WUBRG';
  view.innerHTML = `<h2>${esc(d.n)}</h2>
    <div class="acts" style="margin:10px 0 4px"><a class="btn" href="#coach/p:${encodeURIComponent(d.id)}">Cómo se juega y mejoras</a></div>
    <div class="deckhead"><span>${esc(tipoES(d.t))}</span><span>${esc(d.s)}</span><span>${esc(d.d)}</span><span>${deckCount(d)} cartas</span><span class="mana">${manaHTML([...ci].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((x) => '{' + x + '}').join(''))}</span></div>
    ${d.cmd ? `<div class="dl"><h3>Comandante</h3><div class="list">${d.cmd.map(([n, q]) => rowC([n, q, look(n)])).join('')}</div></div>` : ''}
    <div class="dl"><h3>Curva de maná</h3><div class="curve">${curve.map((v, i) => `<div><b>${v || ''}</b><i style="height:${(v / max) * 80}%"></i>${i === 7 ? '7+' : i}</div>`).join('')}</div></div>
    <div class="dl">${groups.filter((g) => g[1].length).map(([l, a]) => `<h3>${l} (${a.reduce((s, x) => s + x[1], 0)})</h3><div class="list">${a.map(rowC).join('')}</div>`).join('')}</div>
    ${d.side && d.side.length ? `<div class="dl"><h3>Banquillo</h3><div class="list">${d.side.map(([n, q]) => rowC([n, q, look(n)])).join('')}</div></div>` : ''}
    <div class="acts"><a class="btn" href="#coach/p:${encodeURIComponent(d.id)}">Cómo se juega y mejoras</a><button class="ghost" id="copy">Copiar lista</button><a class="btn ghost" href="#newdeck/p:${encodeURIComponent(d.id)}">Copiar a mis mazos</a></div>`;
  $('#copy').addEventListener('click', async () => {
    const t = [...(d.cmd || []).map(([n, q]) => `${q} ${n} *CMDR*`), ...d.main.map(([n, q]) => `${q} ${n}`)].join('\n');
    try { await navigator.clipboard.writeText(t); toast('Lista copiada'); } catch (e) { toast('No se pudo copiar'); }
  });
}

// ================= Inicio =================
window.App = { DB, esc, manaHTML, textHTML, store, view, setTop, tab, go, search, fuzzy, toast };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
loadDB().then(route).catch((e) => {
  console.error(e);
  view.innerHTML = `<div class="loading"><p class="err">No pude cargar la base de datos de cartas.</p><p>Abre la app una vez con internet para descargarla.</p><button onclick="location.reload()">Reintentar</button></div>`;
});
}
