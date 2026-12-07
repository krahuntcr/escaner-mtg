// Construye los datos offline de la app a partir de MTGJSON.
// Uso:
//   node --max-old-space-size=6144 build/build-data.mjs            (descarga de mtgjson.com)
//   node build/build-data.mjs --src=build/fixtures                  (usa archivos locales, para pruebas)
// Archivos que usa (mismo nombre en --src): AtomicCards.json.gz, DeckList.json, AllDeckFiles.tar.gz
import { readFile, writeFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BASE = 'https://mtgjson.com/api/v5/';
const srcArg = process.argv.find(a => a.startsWith('--src='));
const SRC = srcArg ? srcArg.slice(6) : null;
const OUT = path.resolve(process.argv.find(a => a.startsWith('--out='))?.slice(6) || 'site/data');

async function getBuf(name) {
  if (SRC) return readFile(path.join(SRC, name));
  console.log('Descargando', name);
  const r = await fetch(BASE + name);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

// ---------- Cartas ----------
const atomic = JSON.parse(gunzipSync(await getBuf('AtomicCards.json.gz')).toString('utf8'));
const cards = [];
for (const [name, faces] of Object.entries(atomic.data)) {
  const f = faces.filter(x => !x.side || x.side === 'a' || x.side === 'b' || x.side === 'c');
  const a = f[0];
  if (!a) continue;
  if ((a.types || []).some(t => t === 'Card' || t === 'Dungeon')) continue; // no son cartas de mazo
  const multi = f.length > 1;
  const join = (k, sep) => f.map(x => x[k] || '').filter(Boolean).join(sep);
  const es = (a.foreignData || []).find(d => d.language === 'Spanish');
  const esFaces = f.map(x => (x.foreignData || []).find(d => d.language === 'Spanish')).filter(Boolean);
  const leg = a.legalities || {};
  const c = {
    n: name,
    m: multi && a.layout !== 'transform' && a.layout !== 'modal_dfc' ? join('manaCost', ' // ') : (a.manaCost || ''),
    mv: a.manaValue ?? a.convertedManaCost ?? 0,
    t: join('type', ' // '),
    x: multi ? f.map(x => (x.faceName ? x.faceName + ': ' : '') + (x.text || '')).join('\n//\n') : (a.text || ''),
    k: [...new Set(f.flatMap(x => x.keywords || []))],
    ci: (a.colorIdentity || []).join(''),
    ty: [...new Set(f.flatMap(x => x.types || []))],
    st: [...new Set(f.flatMap(x => x.subtypes || []))],
  };
  if (a.power != null) c.p = a.power;
  if (a.toughness != null) c.r = a.toughness;
  if (a.loyalty != null) c.l = a.loyalty;
  if (a.defense != null) c.df = a.defense;
  if (es?.name) c.es = multi && esFaces.length > 1 ? esFaces.map(d => d.faceName || d.name).join(' // ') : es.name;
  if (esFaces.length) {
    const te = esFaces.map(d => d.type || '').filter(Boolean).join(' // ');
    const xe = esFaces.map(d => d.text || '').filter(Boolean).join('\n//\n');
    if (te) c.te = te;
    if (xe) c.xe = xe;
  }
  if (a.edhrecRank) c.er = a.edhrecRank;
  if (leg.commander === 'Legal') c.cl = 1;
  if (!Object.values(leg).some(v => v === 'Legal' || v === 'Restricted')) c.nl = 1; // no legal en ningún formato
  if (a.isFunny) c.fn = 1;
  if (a.layout && a.layout !== 'normal') c.ly = a.layout;
  cards.push(c);
}
cards.sort((p, q) => p.n.localeCompare(q.n));
console.log('Cartas:', cards.length);

// ---------- Precons ----------
const list = JSON.parse((await getBuf('DeckList.json')).toString('utf8')).data;
const tmp = await mkdtemp(path.join(tmpdir(), 'decks-'));
await writeFile(path.join(tmp, 'all.tar.gz'), await getBuf('AllDeckFiles.tar.gz'));
execFileSync('tar', ['-xzf', path.join(tmp, 'all.tar.gz'), '-C', tmp]);
const files = new Map();
async function walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p);
    else if (e.name.endsWith('.json')) files.set(e.name.replace(/\.json$/, ''), p);
  }
}
await walk(tmp);
const slim = arr => {
  const m = new Map();
  for (const c of arr || []) m.set(c.name, (m.get(c.name) || 0) + (c.count || 1));
  return [...m];
};
const decks = [];
for (const d of list) {
  const p = files.get(d.fileName);
  if (!p) continue;
  const data = JSON.parse(await readFile(p, 'utf8')).data;
  const main = slim(data.mainBoard), side = slim(data.sideBoard), cmd = slim(data.commander);
  if (!main.length && !cmd.length) continue;
  const o = { id: d.fileName, n: d.name, s: d.code, d: d.releaseDate || data.releaseDate || '', t: d.type || data.type || '', main };
  if (cmd.length) o.cmd = cmd;
  if (side.length) o.side = side;
  decks.push(o);
}
await rm(tmp, { recursive: true, force: true });
decks.sort((p, q) => (q.d || '').localeCompare(p.d || '') || p.n.localeCompare(q.n));
console.log('Precons:', decks.length);

// ---------- Salida ----------
await mkdir(OUT, { recursive: true });
const version = new Date().toISOString().slice(0, 10) + '-' + cards.length + '-' + decks.length;
await writeFile(path.join(OUT, 'cards.json'), JSON.stringify({ version, cards }));
await writeFile(path.join(OUT, 'decks.json'), JSON.stringify({ version, decks }));
await writeFile(path.join(OUT, 'meta.json'), JSON.stringify({
  version, cards: cards.length, decks: decks.length,
  built: new Date().toISOString(), source: SRC ? 'muestra local' : 'MTGJSON ' + (atomic.meta?.version || ''),
  sample: !!SRC,
}));
console.log('Listo en', OUT, version);
