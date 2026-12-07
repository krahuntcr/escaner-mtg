# Construye los datos de la app desde espejos públicos en GitHub (accesibles desde la sesión de Claude):
#  - JustJakeOne/mtg-card-index (rama data): cartas con texto Oracle, palabras clave y precios, desde Scryfall, diario
#  - taw/magic-preconstructed-decks-data: listas de mazos precon (la misma fuente que exporta MTGJSON)
# Uso: python3 build/build-from-github.py [carpeta_salida]
import csv, gzip, json, io, re, sys, urllib.request, collections, datetime, os

OUT = sys.argv[1] if len(sys.argv) > 1 else 'site/data'
RAW = 'https://raw.githubusercontent.com/'
csv.field_size_limit(10**8)

def get(url):
    print('Descargando', url)
    with urllib.request.urlopen(url, timeout=300) as r:
        return r.read()

cards_csv = gzip.decompress(get(RAW + 'JustJakeOne/mtg-card-index/data/cards.csv.gz')).decode('utf8')
prints_csv = gzip.decompress(get(RAW + 'JustJakeOne/mtg-card-index/data/printings.csv.gz')).decode('utf8')
info = get(RAW + 'JustJakeOne/mtg-card-index/data/BUILD_INFO.txt').decode('utf8')
decks_raw = json.loads(get(RAW + 'taw/magic-preconstructed-decks-data/master/decks_v2.json'))

# Popularidad aproximada: cantidad de impresiones en papel (las cartas muy jugadas se reimprimen más)
prints = collections.Counter()
for p in csv.DictReader(io.StringIO(prints_csv)):
    if p['digital'] != '1':
        prints[p['oracle_id']] += 1

TYPES = ['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land', 'Kindred', 'Tribal']
SKIP_LAYOUTS = {'token', 'double_faced_token', 'emblem', 'art_series', 'planar', 'scheme', 'vanguard', 'front_card', 'reversible_card'}
cards = []
for w in csv.DictReader(io.StringIO(cards_csv)):
    if w['layout'] in SKIP_LAYOUTS or not w['name']:
        continue
    tl = w['type_line']
    if tl.startswith('Card') or 'Token' in tl.split('—')[0]:
        continue
    faces = tl.split(' // ')
    ty, st = [], []
    for f in faces:
        left, _, right = f.partition('—')
        ty += [t for t in TYPES if re.search(r'\b' + t + r'\b', left)]
        st += right.split()
    try:
        mv = float(w['cmc'] or 0)
        mv = int(mv) if mv == int(mv) else mv
    except ValueError:
        mv = 0
    c = {'n': w['name'], 'm': w['mana_cost'], 'mv': mv, 't': tl, 'x': w['oracle_text'],
         'k': [k for k in w['keywords'].split(';') if k], 'ci': w['color_identity'],
         'ty': list(dict.fromkeys(ty)), 'st': list(dict.fromkeys(st))}
    if w['commander_legal'] == 'legal':
        c['cl'] = 1
    if w['usd_min']:
        c['usd'] = w['usd_min']
    if w['layout'] != 'normal':
        c['ly'] = w['layout']
    c['_p'] = prints.get(w['oracle_id'], 0)
    cards.append(c)
# rango de popularidad: 1 = más reimpresa
for i, c in enumerate(sorted(cards, key=lambda c: -c['_p'])):
    c['er'] = i + 1
for c in cards:
    del c['_p']
cards.sort(key=lambda c: c['n'])
print('Cartas:', len(cards))

def slim(arr):
    m = collections.OrderedDict()
    for x in arr or []:
        m[x['name']] = m.get(x['name'], 0) + (x.get('count') or 1)
    return [[k, v] for k, v in m.items()]

decks, ids = [], set()
for d in decks_raw:
    if d.get('category') not in ('deck', 'halfdeck'):
        continue
    main, cmd, side = slim(d.get('cards')), slim(d.get('commander')), slim(d.get('sideboard'))
    if not main and not cmd:
        continue
    base = (d.get('set_code', '') + '-' + re.sub(r'[^a-z0-9]+', '-', d['name'].lower())).strip('-')
    i, n = base, 2
    while i in ids:
        i, n = f'{base}-{n}', n + 1
    ids.add(i)
    o = {'id': i, 'n': d['name'], 's': d.get('set_code', '').upper(), 'sn': d.get('set_name', ''), 'd': d.get('release_date', ''), 't': d.get('type', ''), 'main': main}
    if cmd: o['cmd'] = cmd
    if side: o['side'] = side
    decks.append(o)
decks.sort(key=lambda d: (d['d'], d['n']), reverse=True)
print('Precons:', len(decks))

os.makedirs(OUT, exist_ok=True)
built = re.search(r'bulk_updated_at=(\S+)', info)
version = datetime.date.today().isoformat() + f'-{len(cards)}-{len(decks)}'
json.dump({'version': version, 'cards': cards}, open(f'{OUT}/cards.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump({'version': version, 'decks': decks}, open(f'{OUT}/decks.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump({'version': version, 'cards': len(cards), 'decks': len(decks), 'built': (built.group(1) if built else version)[:10],
           'source': 'Scryfall (vía mtg-card-index) y magic-preconstructed-decks'}, open(f'{OUT}/meta.json', 'w'), ensure_ascii=False)
print('Listo', version)
