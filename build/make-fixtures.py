# Genera archivos de prueba con el mismo formato de MTGJSON (solo para probar sin internet).
# Los textos son aproximados; la app real usa los datos completos de MTGJSON.
import json, gzip, os, tarfile, io

H = os.path.dirname(os.path.abspath(__file__))
F = os.path.join(H, 'fixtures')
os.makedirs(F, exist_ok=True)
LEG = {"commander": "Legal", "legacy": "Legal", "vintage": "Legal"}

def c(name, cost, mv, typ, types, subtypes, text, kw=None, ci="", p=None, r=None, rank=None, es=None, **extra):
    o = {"name": name, "manaCost": cost, "manaValue": mv, "type": typ, "types": types, "subtypes": subtypes,
         "text": text, "colorIdentity": list(ci), "legalities": LEG, "layout": "normal"}
    if kw: o["keywords"] = kw
    if p is not None: o["power"], o["toughness"] = p, r
    if rank: o["edhrecRank"] = rank
    if es: o["foreignData"] = [{"language": "Spanish", "name": es[0], "type": es[1], "text": es[2]}]
    o.update(extra)
    return o

cards = [
 c("Charmed Stray", "{W}", 1, "Creature — Cat", ["Creature"], ["Cat"], "Lifelink\nWhen this creature enters, put a +1/+1 counter on each other creature you control named Charmed Stray.", ["Lifelink"], "W", "1", "1", 9000,
   es=("Callejero encantado", "Criatura — Gato", "Vínculo vital.\nCuando esta criatura entre, pon un contador +1/+1 sobre cada otra criatura que controles llamada Callejero encantado.")),
 c("Ajani's Pridemate", "{1}{W}", 2, "Creature — Cat Soldier", ["Creature"], ["Cat", "Soldier"], "Whenever you gain life, put a +1/+1 counter on Ajani's Pridemate.", None, "W", "2", "2", 300),
 c("Ocelot Pride", "{W}", 1, "Creature — Cat Soldier", ["Creature"], ["Cat", "Soldier"], "First strike, lifelink\nAt the beginning of your end step, if you gained life this turn, create a 1/1 white Cat creature token. Then if you have the city's blessing, for each token you control that entered this turn, create a token that's a copy of it.", ["First strike", "Lifelink", "Ascend"], "W", "1", "1", 1200),
 c("Linden, the Steadfast Queen", "{W}{W}{W}", 3, "Legendary Creature — Human Noble", ["Creature"], ["Human", "Noble"], "Vigilance\nWhenever a white creature you control attacks, you gain 1 life.", ["Vigilance"], "W", "3", "3", 2500),
 c("Soul Warden", "{W}", 1, "Creature — Human Cleric", ["Creature"], ["Human", "Cleric"], "Whenever another creature enters, you gain 1 life.", None, "W", "1", "1", 150),
 c("Archangel of Thune", "{3}{W}{W}", 5, "Creature — Angel", ["Creature"], ["Angel"], "Flying\nLifelink\nWhenever you gain life, put a +1/+1 counter on each creature you control.", ["Flying", "Lifelink"], "W", "3", "4", 250),
 c("Heliod, Sun-Crowned", "{2}{W}", 3, "Legendary Enchantment Creature — God", ["Enchantment", "Creature"], ["God"], "Indestructible\nAs long as your devotion to white is less than five, Heliod isn't a creature.\nWhenever you gain life, put a +1/+1 counter on target creature or enchantment you control.\n{1}{W}: Another target creature gains lifelink until end of turn.", ["Indestructible"], "W", "5", "5", 400),
 c("Arahbo, Roar of the World", "{3}{G}{W}", 5, "Legendary Creature — Cat Avatar", ["Creature"], ["Cat", "Avatar"], "Eminence — At the beginning of combat on your turn, if Arahbo is in the command zone or on the battlefield, another target Cat you control gets +3/+3 until end of turn.\nWhenever another Cat you control attacks, you may pay {1}{G}{W}. If you do, it gains trample and gets +X/+X until end of turn, where X is its power.", ["Eminence"], "GW", "5", "5", 3000),
 c("Regal Caracal", "{3}{W}{W}", 5, "Creature — Cat", ["Creature"], ["Cat"], "Other Cats you control get +1/+1 and have lifelink.\nWhen Regal Caracal enters, create two 1/1 white Cat creature tokens with lifelink.", None, "W", "3", "3", 2200),
 c("Hardened Scales", "{G}", 1, "Enchantment", ["Enchantment"], [], "If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.", None, "G", rank=200),
 c("Anointed Procession", "{3}{W}", 4, "Enchantment", ["Enchantment"], [], "If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead.", None, "W", rank=180),
 c("Relentless Rats", "{1}{B}{B}", 3, "Creature — Rat", ["Creature"], ["Rat"], "Relentless Rats gets +1/+1 for each other creature on the battlefield named Relentless Rats.\nA deck can have any number of cards named Relentless Rats.", None, "B", "2", "2", 4000),
 c("Lightning Bolt", "{R}", 1, "Instant", ["Instant"], [], "Lightning Bolt deals 3 damage to any target.", None, "R", rank=100, es=("Rayo", "Instantáneo", "El Rayo hace 3 puntos de daño a cualquier objetivo.")),
 c("Sol Ring", "{1}", 1, "Artifact", ["Artifact"], [], "{T}: Add {C}{C}.", None, "", rank=1),
 c("Plains", "", 0, "Basic Land — Plains", ["Land"], ["Plains"], "({T}: Add {W}.)", None, "W", rank=5, supertypes=["Basic"]),
 c("Forest", "", 0, "Basic Land — Forest", ["Land"], ["Forest"], "({T}: Add {G}.)", None, "G", rank=6, supertypes=["Basic"]),
 c("Viscera Seer", "{B}", 1, "Creature — Vampire Wizard", ["Creature"], ["Vampire", "Wizard"], "Sacrifice a creature: Scry 1.", ["Scry"], "B", "1", "1", 350),
 c("Blood Artist", "{1}{B}", 2, "Creature — Vampire", ["Creature"], ["Vampire"], "Whenever Blood Artist or another creature dies, target player loses 1 life and you gain 1 life.", None, "B", "0", "1", 120),
 c("Doubling Season", "{4}{G}", 5, "Enchantment", ["Enchantment"], [], "If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead.\nIf an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead.", None, "G", rank=90),
 c("Serra Angel", "{3}{W}{W}", 5, "Creature — Angel", ["Creature"], ["Angel"], "Flying, vigilance", ["Flying", "Vigilance"], "W", "4", "4", 5000, es=("Ángel de Serra", "Criatura — Ángel", "Vuela, vigilancia.")),
 c("Goblin Guide", "{R}", 1, "Creature — Goblin Scout", ["Creature"], ["Goblin", "Scout"], "Haste\nWhenever Goblin Guide attacks, defending player reveals the top card of their library. If it's a land card, that player puts it into their hand.", ["Haste"], "R", "2", "2", 6000),
 c("Colossal Dreadmaw", "{4}{G}{G}", 6, "Creature — Dinosaur", ["Creature"], ["Dinosaur"], "Trample", ["Trample"], "G", "6", "6", 9500),
 c("Typhoid Rats", "{B}", 1, "Creature — Rat", ["Creature"], ["Rat"], "Deathtouch", ["Deathtouch"], "B", "1", "1", 7000),
 c("Ephemerate", "{W}", 1, "Instant", ["Instant"], [], "Exile target creature you control, then return it to the battlefield under its owner's control.\nRebound", ["Rebound"], "W", rank=500),
 c("Panharmonicon", "{4}", 4, "Artifact", ["Artifact"], [], "If an artifact or creature entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.", None, "", rank=700),
 c("Felidar Sovereign", "{4}{W}{W}", 6, "Creature — Cat Beast", ["Creature"], ["Cat", "Beast"], "Vigilance, lifelink\nAt the beginning of your upkeep, if you have 40 or more life, you win the game.", ["Vigilance", "Lifelink"], "W", "4", "6", 1500),
 c("Leonin Vanguard", "{W}", 1, "Creature — Cat Soldier", ["Creature"], ["Cat", "Soldier"], "At the beginning of combat on your turn, if you control three or more creatures, Leonin Vanguard gets +1/+1 until end of turn and you gain 1 life.", None, "W", "1", "1", 8000),
 c("Swords to Plowshares", "{W}", 1, "Instant", ["Instant"], [], "Exile target creature. Its controller gains life equal to its power.", None, "W", rank=20),
 c("Rhox Faithmender", "{3}{W}", 4, "Creature — Rhino Monk", ["Creature"], ["Rhino", "Monk"], "Lifelink\nIf you would gain life, you gain twice that much life instead.", ["Lifelink"], "W", "1", "5", 900),
 c("Basri's Lieutenant", "{3}{W}", 4, "Creature — Human Knight", ["Creature"], ["Human", "Knight"], "Vigilance, protection from multicolored\nWhen Basri's Lieutenant enters, put a +1/+1 counter on target creature you control.\nWhenever Basri's Lieutenant or another creature you control dies, if it had a +1/+1 counter on it, create a 2/2 white Knight creature token with vigilance.", ["Vigilance", "Protection"], "W", "3", "4", 1800),
]
dfc = [
 {"name": "Delver of Secrets // Insectile Aberration", "faceName": "Delver of Secrets", "side": "a", "manaCost": "{U}", "manaValue": 1, "type": "Creature — Human Wizard", "types": ["Creature"], "subtypes": ["Human", "Wizard"], "text": "At the beginning of your upkeep, look at the top card of your library. You may reveal that card. If an instant or sorcery card is revealed this way, transform Delver of Secrets.", "power": "1", "toughness": "1", "colorIdentity": ["U"], "legalities": LEG, "layout": "transform", "edhrecRank": 3500},
 {"name": "Delver of Secrets // Insectile Aberration", "faceName": "Insectile Aberration", "side": "b", "manaCost": "", "manaValue": 1, "type": "Creature — Human Insect", "types": ["Creature"], "subtypes": ["Human", "Insect"], "text": "Flying", "keywords": ["Flying"], "power": "3", "toughness": "2", "colorIdentity": ["U"], "legalities": LEG, "layout": "transform"},
]
data = {o["name"]: [o] for o in cards}
data[dfc[0]["name"]] = dfc
with gzip.open(os.path.join(F, 'AtomicCards.json.gz'), 'wt', encoding='utf8') as f:
    json.dump({"meta": {"version": "fixture"}, "data": data}, f)

def card(n, k=1): return {"name": n, "count": k, "uuid": "x"}
decks = [
 ("Mazo de ejemplo: Gatos de vida", "EJ1", "2026-11-14", "Commander Deck", "MuestraGatos_EJ1",
  [card("Ajani's Pridemate"), card("Ocelot Pride"), card("Charmed Stray"), card("Regal Caracal"), card("Felidar Sovereign"), card("Soul Warden"), card("Archangel of Thune"), card("Swords to Plowshares"), card("Sol Ring"), card("Plains", 30), card("Forest", 10)],
  [card("Arahbo, Roar of the World")]),
 ("Mazo de ejemplo: Inicio rojo-negro", "EJ2", "2025-04-11", "Starter Deck", "MuestraInicio_EJ2",
  [card("Goblin Guide", 4), card("Lightning Bolt", 4), card("Typhoid Rats", 4), card("Blood Artist", 2), card("Viscera Seer", 2), card("Relentless Rats", 8)], []),
]
lst = []
buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode='w:gz') as tar:
    for name, code, date, typ, fn, main, cmd in decks:
        lst.append({"code": code, "fileName": fn, "name": name, "releaseDate": date, "type": typ})
        b = json.dumps({"meta": {}, "data": {"code": code, "name": name, "releaseDate": date, "type": typ, "mainBoard": main, "sideBoard": [], "commander": cmd}}).encode()
        ti = tarfile.TarInfo(f"AllDeckFiles/{fn}.json"); ti.size = len(b); tar.addfile(ti, io.BytesIO(b))
open(os.path.join(F, 'AllDeckFiles.tar.gz'), 'wb').write(buf.getvalue())
json.dump({"meta": {}, "data": lst}, open(os.path.join(F, 'DeckList.json'), 'w'))
print('fixtures ok')
