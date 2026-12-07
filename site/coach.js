// Entrenador de mazos: cómo se juega un mazo (precon o propio) y qué cartas agregar, quitar o cambiar.
// Con Claude disponible (versión dentro de Claude) el análisis lo hace Claude; si no, reglas locales.
(function () {
  const A = () => window.App;
  const R = (s) => new RegExp(s, 'i');
  const ROLES = {
    tierras: { label: 'Tierras' },
    ramp: { label: 'Aceleración de maná', re: R("add \\{|add (one|two|three) mana|search your library for (a|up to \\w+|two) (basic )?(land|forest|plains|island|swamp|mountain)|put (a|that|up to \\w+) (basic )?lands? cards? onto the battlefield|create (a|two|\\w+) treasure|play an additional land") },
    robo: { label: 'Robo de cartas', re: R("\\bdraws? (a|an additional|two|three|four|x|\\d+) cards?|\\binvestigate\\b|create (a|two) clue|exile the top card[^.]*you may (play|cast)|\\bconnive") },
    removal: { label: 'Removal (quitar amenazas)', re: R("(destroy|exile) (target|up to (one|two) target) [^.]*(creature|artifact|enchantment|planeswalker|permanent|battle)|deals? \\d+ damage to (target|any target|up to)|\\bfights?\\b|return target (creature|nonland permanent)[^.]* to (its|their) owner's hand|counter target|target (creature|player) [^.]*sacrifices?|gets -\\d+/-\\d+") },
    barrido: { label: 'Barridos', re: R("(destroy|exile) all (other )?(creatures|nonland permanents|artifacts|enchantments)|each creature gets -|deals \\d+ damage to each creature|return all (nonland|creatures)") },
    proteccion: { label: 'Protección', re: R("(gains?|have|has) (hexproof|indestructible|shroud|protection)|phase out|counter target (spell|activated)") },
  };
  const MIN = {
    commander: { tierras: [35, 38], ramp: 10, robo: 10, removal: 8, barrido: 2 },
    constructed: { tierras: [22, 26], ramp: 0, robo: 4, removal: 6, barrido: 0 },
    limited: { tierras: [16, 18], ramp: 0, robo: 2, removal: 3, barrido: 0 },
  };

  function roles(c) {
    const S = window.Sinergias; S.prep(c);
    const out = [];
    if (c.ty.includes('Land')) { out.push('tierras'); return out; }
    for (const k of ['ramp', 'robo', 'removal', 'barrido', 'proteccion']) if (ROLES[k].re.test(c._tx)) out.push(k);
    return out;
  }

  // ---------- Lista de texto ----------
  function parseList(text) {
    const { DB, fuzzy } = A();
    let sec = 'main';
    const main = new Map(), cmd = new Map(), side = new Map(), unknown = [];
    for (let line of text.split(/\r?\n/)) {
      line = line.trim();
      if (!line || /^(\/\/|#)/.test(line)) continue;
      const h = line.toLowerCase().replace(/[:\s]+$/, '');
      if (/^(commander|comandante|commanders)( \(\d+\))?$/.test(h)) { sec = 'cmd'; continue; }
      if (/^(deck|mazo|main|mainboard|main deck|cartas)( \(\d+\))?$/.test(h)) { sec = 'main'; continue; }
      if (/^(sideboard|banquillo|side|maybeboard)( \(\d+\))?$/.test(h)) { sec = 'side'; continue; }
      let m = line.match(/^(\d+)\s*x?\s+(.+)$/i);
      let q = m ? +m[1] : 1, name = m ? m[2] : line;
      let isCmd = /\*cmdr\*|\[commander\]/i.test(name);
      name = name.replace(/\*[a-z]+\*/gi, '').replace(/\[[^\]]*\]/g, '').replace(/\s+\([A-Za-z0-9]{2,6}\)(\s+[\w★-]+)?\s*$/, '').replace(/\s+#.*$/, '').trim();
      if (!name) continue;
      let c = DB.get(name);
      if (!c && name.includes('/') && !name.includes(' // ')) c = DB.get(name.replace(/\s*\/\s*/, ' // '));
      if (!c) { const f = fuzzy(name, 1)[0]; if (f && f.sc >= 0.8) c = f.c; }
      if (!c) { unknown.push(name); continue; }
      const tgt = isCmd || sec === 'cmd' ? cmd : sec === 'side' ? side : main;
      tgt.set(c.n, (tgt.get(c.n) || 0) + q);
    }
    return { main: [...main], cmd: [...cmd], side: [...side], unknown };
  }
  const listText = (d) => [...(d.cmd || []).map(([n, q]) => `${q} ${n} *CMDR*`), ...d.main.map(([n, q]) => `${q} ${n}`)].join('\n');

  // ---------- Análisis local ----------
  function analyze(d) {
    const { DB } = A();
    const S = window.Sinergias;
    const cmd = (d.cmd || []).map(([n]) => DB.get(n)).filter(Boolean);
    const rows = d.main.map(([n, q]) => ({ c: DB.get(n), n, q })).filter((x) => x.c);
    const total = [...(d.cmd || []), ...d.main].reduce((s, x) => s + x[1], 0);
    const formato = cmd.length || (total >= 95 && rows.every((x) => x.q === 1 || /Basic/.test(x.c.t))) ? 'commander' : total <= 45 ? 'limited' : 'constructed';
    const ci = new Set(); (cmd.length ? cmd : rows.map((x) => x.c)).forEach((c) => c.ci.split('').forEach((x) => x && ci.add(x)));
    const count = { tierras: 0, ramp: 0, robo: 0, removal: 0, barrido: 0, proteccion: 0 };
    const tipos = { Creature: 0, Instant: 0, Sorcery: 0, Artifact: 0, Enchantment: 0, Planeswalker: 0, Land: 0 };
    const curve = new Array(8).fill(0); let mvSum = 0, spells = 0;
    const rolesOf = new Map();
    for (const { c, q } of [...rows, ...cmd.map((c) => ({ c, q: 1 }))]) {
      const r = roles(c); rolesOf.set(c.n, r);
      r.forEach((k) => (count[k] += q));
      for (const t in tipos) if (c.ty.includes(t)) tipos[t] += q;
      if (!c.ty.includes('Land')) { curve[Math.min(7, Math.floor(c.mv))] += q; mvSum += c.mv * q; spells += q; }
    }
    const mvAvg = spells ? mvSum / spells : 0;
    // temas del mazo
    const temas = S.TEMAS.map((T) => {
      let da = 0, quiere = 0; const cartas = [];
      for (const { c, q } of [...rows, ...cmd.map((c) => ({ c, q: 1 }))]) { const a = T.da(c), b = T.quiere(c); if (a) da += q; if (b) quiere += q; if (a || b) cartas.push(c); }
      return { T, da, quiere, n: cartas.length, cartas, peso: Math.min(da, quiere) * 2 + da + quiere + (cmd.some((c) => T.da(c) || T.quiere(c)) ? 6 : 0) };
    }).filter((x) => x.da >= 2 && x.quiere >= 1).sort((a, b) => b.peso - a.peso).slice(0, 3);
    const sub = new Map();
    for (const { c, q } of [...rows, ...cmd.map((c) => ({ c, q: 1 }))]) if (c.ty.includes('Creature')) c.st.forEach((s) => sub.set(s, (sub.get(s) || 0) + q));
    const tribu = [...sub].sort((a, b) => b[1] - a[1]).find(([s, k]) => k >= (formato === 'commander' ? 10 : 7) && !['Human', 'Soldier', 'Warrior', 'Wizard'].includes(s) || (cmd.some((c) => new RegExp('\\b' + s + 's?\\b').test(c._tx || '')) && k >= 5));
    const arquetipo = tipos.Creature >= (formato === 'commander' ? 30 : 22) && mvAvg <= 2.8 ? 'Agresivo' : tipos.Creature <= (formato === 'commander' ? 15 : 10) && count.removal + count.robo >= (formato === 'commander' ? 20 : 12) ? 'Control' : (tipos.Instant + tipos.Sorcery) >= (formato === 'commander' ? 30 : 20) ? 'Hechizos' : 'Midrange';
    return { d, formato, cmd, rows, total, ci, count, tipos, curve, mvAvg, temas, tribu: tribu ? tribu[0] : null, arquetipo, rolesOf };
  }

  function planLocal(a) {
    const P = { Agresivo: 'baja criaturas baratas en los primeros turnos y ataca antes de que el rival se organice', Control: 'aguanta los primeros turnos quitando amenazas, roba cartas y gana tarde con pocas amenazas fuertes', Hechizos: 'encadena instantáneos y conjuros para sacar ventaja y potenciar las cartas que se disparan con ellos', Midrange: 'juega criaturas eficientes en la curva, cambia cartas con el rival y gana con las de mayor calidad en el juego medio' };
    const top = (arr) => arr.sort((x, y) => (x.er || 9e5) - (y.er || 9e5)).slice(0, 4).map((c) => c.n);
    const lineas = [];
    lineas.push(`Mazo ${a.arquetipo.toLowerCase()}${a.cmd.length ? ' liderado por ' + a.cmd.map((c) => c.n).join(' y ') : ''}: ${P[a.arquetipo]}.`);
    if (a.temas.length) lineas.push('Su motor principal: ' + a.temas.map((t) => t.T.label.toLowerCase() + ' (' + t.T.por.charAt(0).toLowerCase() + t.T.por.slice(1) + ')').join('; ') + '.');
    if (a.tribu) lineas.push(`Tiene una base tribal de ${a.tribu}: prioriza las cartas que mejoran a ese tipo.`);
    const clave = a.temas.length ? top([...new Set(a.temas.flatMap((t) => t.cartas.filter((c) => t.T.quiere(c))))]) : [];
    const inicio = `Turnos 1 a 3: busca ${a.count.ramp >= 6 ? 'jugar tierra cada turno y bajar aceleración de maná' : 'jugar tierra cada turno y tus cartas de coste 1-2'}. Mulligan si la mano tiene menos de 2 o más de 5 tierras.`;
    const medio = `${a.temas.length ? 'Arma el motor de ' + a.temas[0].T.label.toLowerCase() + (clave.length ? ' con ' + clave.slice(0, 2).join(' y ') : '') : 'Desarrolla tus mejores amenazas'}, y guarda removal para lo que amenace con ganarte.`;
    const fin = `${a.arquetipo === 'Control' ? 'Cuando el rival se quede sin recursos, baja tus amenazas grandes y protégelas' : 'Ataca cuando tengas ventaja en la mesa o un efecto que multiplique tu daño'}.`;
    return { resumen: lineas.join(' '), inicio, medio, final: fin, clave };
  }

  function recomendaciones(a, o) {
    const { DB } = A();
    const S = window.Sinergias;
    const m = MIN[a.formato];
    const enMazo = new Set([...a.rows.map((x) => x.c.n), ...a.cmd.map((c) => c.n)]);
    const falta = [];
    const [lmin, lmax] = m.tierras;
    for (const k of ['ramp', 'robo', 'removal', 'barrido']) if (m[k] && a.count[k] < m[k]) falta.push(k);
    const fortalezas = [], debilidades = [];
    for (const k of ['ramp', 'robo', 'removal', 'barrido']) {
      if (!m[k]) continue;
      (a.count[k] >= m[k] ? fortalezas : debilidades).push(`${ROLES[k].label}: ${a.count[k]} ${a.count[k] >= m[k] ? '(suficiente)' : '(lo recomendado es ' + m[k] + ' o más)'}`);
    }
    if (a.count.tierras < lmin) debilidades.push(`Tierras: ${a.count.tierras} (recomendado ${lmin}-${lmax})`);
    else if (a.count.tierras > lmax) debilidades.push(`Tierras: ${a.count.tierras}, un poco alto (recomendado ${lmin}-${lmax})`);
    else fortalezas.push(`Tierras: ${a.count.tierras} (bien)`);
    if (a.mvAvg > (a.formato === 'commander' ? 3.6 : 3.1)) debilidades.push(`Curva alta: costo promedio ${a.mvAvg.toFixed(2)}`);
    if (a.temas.length) fortalezas.push('Tema claro: ' + a.temas.map((t) => t.T.label).join(', '));

    // Quitar: las que no aportan a ningún tema ni rol, más caras y menos jugadas
    const temaSet = a.temas.map((t) => t.T);
    const tribuRe = a.tribu ? new RegExp('\\b' + a.tribu + 's?\\b') : null;
    const aporta = (c) => temaSet.some((T) => T.da(c) || T.quiere(c)) || (a.tribu && (c.st.includes(a.tribu) || tribuRe.test(c._tx)));
    const cortes = a.rows.filter(({ c }) => !c.ty.includes('Land') && !a.cmd.includes(c)).map(({ c }) => {
      const r = a.rolesOf.get(c.n) || [];
      let s = 0;
      if (!aporta(c)) s += 3;
      if (!r.length) s += 2;
      s += Math.max(0, c.mv - 3) * 0.8;
      s += Math.min(3, (c.er || 30000) / 8000);
      return { c, s, r };
    }).sort((x, y) => y.s - x.s).slice(0, o.max || 6)
      .map(({ c, r }) => ({ c, motivo: [!aporta(c) ? 'no aporta a los temas principales del mazo' : '', !r.length ? 'no cumple un rol (maná, robo, removal)' : '', c.mv >= 5 ? 'es cara (' + c.mv + ' de maná)' : ''].filter(Boolean).join(', ') || 'es de las menos jugadas del mazo' }));

    // Agregar: cartas que llenan lo que falta y siguen los temas
    const commander = a.formato === 'commander';
    const ok = (c) => !enMazo.has(c.n) && !c.fn && !c.nl && !/Basic/.test(c.t) && (!commander || c.cl) && [...c.ci].every((x) => a.ci.has(x)) && (!o.barato || !c.usd || +c.usd <= o.barato);
    const pool = DB.cards.filter(ok);
    const scored = pool.map((c) => {
      S.prep(c);
      const r = roles(c);
      let s = 0; const why = [];
      for (const k of falta) if (r.includes(k)) { s += 4; why.push('suma ' + ROLES[k].label.toLowerCase()); }
      for (const t of a.temas) if (t.T.quiere(c) || t.T.da(c)) { s += 3; why.push('encaja con ' + t.T.label.toLowerCase()); }
      if (a.tribu && (c.st.includes(a.tribu) || tribuRe.test(c._tx))) { s += 2; why.push('apoya la tribu ' + a.tribu); }
      if (c.ty.includes('Land')) s -= 2;
      if (c.mv >= 6) s -= 1.5;
      s += 2.5 - Math.min(2.5, (c.er || 30000) / 6000);
      return { c, s, why };
    }).filter((x) => x.why.length).sort((x, y) => y.s - x.s);
    const agregar = scored.slice(0, o.max || 8).map(({ c, why }) => ({ c, motivo: why.join(', ') }));
    const cambios = cortes.slice(0, Math.min(cortes.length, agregar.length, 5)).map((q, i) => ({ sale: q.c, entra: agregar[i].c, motivo: `Sale porque ${q.motivo}; entra porque ${agregar[i].motivo}.` }));
    return { fortalezas, debilidades, quitar: cortes, agregar, cambios };
  }

  // ---------- Claude ----------
  async function coachAI(a, o) {
    const App = A();
    const list = [...a.cmd.map((c) => `1 ${c.n} (comandante)`), ...a.rows.map((x) => `${x.q} ${x.n}`)].join('\n');
    const p = `Eres un experto entrenador de Magic: The Gathering. Analiza este mazo para un jugador hispanohablante.
Nombre: ${a.d.n}. Formato probable: ${a.formato}. Identidad de color: ${[...a.ci].join('') || 'incoloro'}.
Conteos calculados: ${JSON.stringify(a.count)}; tipos ${JSON.stringify(a.tipos)}; costo promedio ${a.mvAvg.toFixed(2)}.
Lista:
${list}

${o.barato ? `Para las cartas que recomiendes agregar, prefiere cartas baratas (menos de US$${o.barato} cada una).` : ''}${a.formato === 'commander' ? ' Solo recomienda cartas legales en Commander dentro de la identidad de color del comandante.' : ''}
Responde SOLO JSON válido, todo en español excepto los nombres de cartas (nombre oficial EXACTO en inglés):
{"arquetipo":"","resumen":"3-4 frases: qué hace el mazo y cómo gana","inicio":"cómo jugar los turnos 1-3 y cuándo hacer mulligan","medio":"plan del juego medio","final":"cómo cerrar la partida","clave":["4-6 cartas clave del mazo"],"consejos":["3-5 consejos concretos de juego"],"fortalezas":["..."],"debilidades":["..."],"cambios":[{"sale":"carta del mazo","entra":"carta nueva","motivo":"por qué"}],"agregar":[{"nombre":"","motivo":""}],"quitar":[{"nombre":"carta del mazo","motivo":""}]}
Da 5 cambios, 5 para agregar y 5 para quitar. Las que salen o se quitan deben estar en la lista. No repitas cartas entre secciones.`;
    return App.askAI(p, { timeout: 120000 });
  }

  // ---------- Mis mazos ----------
  const mine = () => A().store.get('misMazos', []);
  const saveMine = (l) => A().store.set('misMazos', l);
  const getMine = (id) => mine().find((d) => d.id === id);
  function putMine(d) { const l = mine(); const i = l.findIndex((x) => x.id === d.id); if (i >= 0) l[i] = d; else l.unshift(d); saveMine(l); }
  const newId = () => 'm' + Date.now().toString(36);
  function deckByRef(ref) {
    if (ref.startsWith('u:')) return getMine(ref.slice(2));
    return A().DB.decks.find((x) => x.id === ref.slice(2));
  }

  function segHTML(on) {
    return `<div class="seg"><a href="#precons" class="${on === 'p' ? 'on' : ''}">Precons</a><a href="#mydecks" class="${on === 'm' ? 'on' : ''}">Mis mazos</a></div>`;
  }

  function myDecksView() {
    const { view, setTop, tab, esc } = A();
    setTop('Mis mazos', false); tab('precons');
    const l = mine();
    view.innerHTML = `${segHTML('m')}
      <div class="acts" style="margin:0 0 14px"><a class="btn" href="#newdeck">Nuevo mazo</a></div>
      <div class="list">${l.length ? l.map((d) => `<a class="row" href="#mydeck/${esc(d.id)}"><b>${esc(d.n)}</b><span class="score">${[...(d.cmd || []), ...d.main].reduce((s, x) => s + x[1], 0)}</span><small>${d.cmd && d.cmd.length ? 'Comandante: ' + esc(d.cmd.map((x) => x[0]).join(' y ')) : 'Mazo propio'}</small></a>`).join('') : '<p class="meta">Todavía no tienes mazos. Crea uno pegando una lista (de Moxfield, Archidekt, Arena, etc.) o agregando cartas desde el escáner.</p>'}</div>`;
  }

  function newDeckView(arg) {
    const { view, setTop, tab, esc, go } = A();
    const base = arg ? deckByRef(arg) : null;
    const editing = !!(base && arg.startsWith('u:'));
    setTop(editing ? 'Editar mazo' : base ? 'Copiar mazo' : 'Nuevo mazo', true); tab('precons');
    view.innerHTML = `<label class="lbl" for="dn">Nombre</label><input id="dn" value="${esc(base ? base.n + (editing ? '' : ' (mío)') : '')}" placeholder="Ej.: Gatos de vida">
      <label class="lbl" for="dl">Lista de cartas</label>
      <textarea id="dl" rows="12" placeholder="1 Charmed Stray&#10;1 Ajani's Pridemate&#10;30 Plains&#10;&#10;Para el comandante escribe *CMDR* al final o ponlo bajo la línea Commander">${esc(base ? listText(base) : '')}</textarea>
      <p class="meta">Acepta listas exportadas de Arena, Moxfield, Archidekt o escritas a mano. También puedes dejarla vacía y agregar cartas desde el escáner o el buscador.</p>
      <div id="perr"></div><div class="acts"><button id="save">Guardar mazo</button></div>`;
    $$('#save').addEventListener('click', () => {
      const r = parseList($$('#dl').value);
      const d = { id: editing ? base.id : newId(), n: $$('#dn').value.trim() || 'Mazo sin nombre', main: r.main, cmd: r.cmd, side: r.side, t: 'Propio', d: new Date().toLocaleDateString('en-CA') };
      putMine(d);
      if (r.unknown.length) A().toast(`${r.unknown.length} cartas no reconocidas`);
      go('#mydeck/' + d.id);
      if (r.unknown.length) setTimeout(() => { const n = document.getElementById('unk'); if (n) n.innerHTML = `<p class="note">No reconocí: ${esc(r.unknown.join(', '))}. Revisa cómo están escritas.</p>`; }, 80);
    });
  }
  const $$ = (s) => document.querySelector(s);

  function myDeckView(id) {
    const { view, setTop, tab, esc, manaHTML, DB, search, go, toast } = A();
    const d = getMine(id);
    if (!d) { setTop('Mazo', true); view.innerHTML = '<p>No encontré ese mazo.</p>'; return; }
    setTop(d.n, true); tab('precons');
    const total = [...(d.cmd || []), ...d.main].reduce((s, x) => s + x[1], 0);
    const row = (n, q, sec) => { const c = DB.get(n); return `<div class="row ed"><a class="q" href="#card/${encodeURIComponent(n)}">${q}</a><a href="#card/${encodeURIComponent(n)}"><b>${esc(n)}</b></a><span class="mana">${c ? manaHTML(c.m) : ''}</span><span class="qb"><button class="ghost" data-a="-" data-s="${sec}" data-n="${esc(n)}" aria-label="Quitar una">−</button><button class="ghost" data-a="+" data-s="${sec}" data-n="${esc(n)}" aria-label="Agregar una">+</button></span></div>`; };
    view.innerHTML = `<h2>${esc(d.n)}</h2><div class="deckhead"><span>${total} cartas</span><span>Mazo propio</span></div>
      <div id="unk"></div>
      <div class="acts"><a class="btn" href="#coach/u:${esc(d.id)}">Cómo se juega y mejoras</a><button class="ghost" id="cp">Copiar lista</button></div>
      <div class="dl"><h3>Agregar carta</h3><input id="aq" type="search" placeholder="Busca una carta para agregarla" autocomplete="off"><div class="list" id="ar" style="margin-top:8px"></div></div>
      ${d.cmd && d.cmd.length ? `<div class="dl"><h3>Comandante</h3><div class="list">${d.cmd.map(([n, q]) => row(n, q, 'cmd')).join('')}</div></div>` : ''}
      <div class="dl"><h3>Mazo (${d.main.reduce((s, x) => s + x[1], 0)})</h3><div class="list">${d.main.map(([n, q]) => row(n, q, 'main')).join('') || '<p class="meta">Vacío.</p>'}</div></div>
      <div class="acts" style="margin-top:24px"><a class="btn ghost" href="#newdeck/u:${esc(d.id)}">Editar como texto</a><button class="ghost" id="del">Borrar mazo</button></div>`;
    view.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      const arr = b.dataset.s === 'cmd' ? d.cmd : d.main;
      const i = arr.findIndex((x) => x[0] === b.dataset.n); if (i < 0) return;
      arr[i][1] += b.dataset.a === '+' ? 1 : -1; if (arr[i][1] <= 0) arr.splice(i, 1);
      putMine(d); myDeckView(id);
    }));
    const aq = $$('#aq');
    aq.addEventListener('input', () => {
      const r = search(aq.value, 8);
      $$('#ar').innerHTML = r.map((c) => `<div class="row"><b>${esc(c.n)}</b><span class="qb"><button class="ghost" data-add="${esc(c.n)}">Agregar</button>${c.ty.includes('Creature') && /Legendary/.test(c.t) ? `<button class="ghost" data-cmd="${esc(c.n)}">Comandante</button>` : ''}</span><small>${esc(c.t)}</small></div>`).join('');
      $$('#ar').querySelectorAll('[data-add],[data-cmd]').forEach((b) => b.addEventListener('click', () => {
        const n = b.dataset.add || b.dataset.cmd, arr = b.dataset.cmd ? (d.cmd = d.cmd || []) : d.main;
        const x = arr.find((y) => y[0] === n); if (x) x[1]++; else arr.push([n, 1]);
        putMine(d); toast('Agregada: ' + n); myDeckView(id);
      }));
    });
    $$('#cp').addEventListener('click', async () => { try { await navigator.clipboard.writeText(listText(d)); toast('Lista copiada'); } catch (e) { toast('No se pudo copiar'); } });
    $$('#del').addEventListener('click', () => {
      const b = $$('#del');
      if (b.dataset.sure) { saveMine(mine().filter((x) => x.id !== id)); go('#mydecks'); }
      else { b.dataset.sure = 1; b.textContent = 'Toca otra vez para borrar'; }
    });
  }

  // Agregar una carta a un mazo propio (desde la vista de carta)
  function addToDeckHTML(name) {
    const { esc } = A();
    const l = mine();
    return `<div class="addto"><select id="addSel"><option value="">Agregar a un mazo…</option>${l.map((d) => `<option value="${esc(d.id)}">${esc(d.n)}</option>`).join('')}<option value="__new">+ Mazo nuevo</option></select></div>`;
  }
  function bindAddToDeck(name) {
    const s = $$('#addSel'); if (!s) return;
    s.addEventListener('change', () => {
      let d;
      if (s.value === '__new') { d = { id: newId(), n: 'Mazo nuevo', main: [], cmd: [], t: 'Propio', d: new Date().toLocaleDateString('en-CA') }; }
      else d = getMine(s.value);
      if (!d) return;
      const x = d.main.find((y) => y[0] === name); if (x) x[1]++; else d.main.push([name, 1]);
      putMine(d); A().toast('Agregada a ' + d.n); s.value = '';
      if (s.dataset.go !== '0' && d.main.length === 1) A().go('#mydeck/' + d.id);
    });
  }

  // ---------- Vista: entrenador ----------
  const coachOpts = () => A().store.get('coachOpts', { barato: 0 });
  function coachView(ref) {
    const App = A(); const { view, setTop, tab, esc, manaHTML, DB, store } = App;
    const d = deckByRef(ref);
    if (!d) { setTop('Mazo', true); view.innerHTML = '<p>No encontré ese mazo.</p>'; return; }
    setTop('Entrenador', true); tab('precons');
    const o = coachOpts();
    const a = analyze(d);
    const m = MIN[a.formato];
    const link = (n) => `<a href="#card/${encodeURIComponent(n)}">${esc(n)}</a>`;
    const fmt = { commander: 'Commander', constructed: 'Construido (60)', limited: 'Limitado (40)' }[a.formato];
    view.innerHTML = `<h2>${esc(d.n)}</h2>
      <div class="deckhead"><span>${fmt}</span><span>${a.total} cartas</span><span>Costo promedio ${a.mvAvg.toFixed(2)}</span><span class="mana">${manaHTML([...a.ci].sort((x, y) => 'WUBRG'.indexOf(x) - 'WUBRG'.indexOf(y)).map((x) => '{' + x + '}').join(''))}</span></div>
      <div class="stats">${['tierras', 'ramp', 'robo', 'removal', 'barrido'].map((k) => { const need = k === 'tierras' ? m.tierras[0] : m[k]; const ok = !need || a.count[k] >= need; return `<div class="st ${ok ? '' : 'low'}"><b>${a.count[k]}</b><span>${esc(ROLES[k].label)}</span>${need ? `<small>meta ${k === 'tierras' ? m.tierras.join('-') : need + '+'}</small>` : ''}</div>`; }).join('')}</div>
      <div class="chips"><button aria-pressed="${!!o.barato}" id="cheap">Recomendar solo cartas baratas (≤ US$5)</button></div>
      <div id="cAI"></div>`;
    $$('#cheap').addEventListener('click', () => { const x = coachOpts(); x.barato = x.barato ? 0 : 5; store.set('coachOpts', x); coachView(ref); });
    const out = $$('#cAI');
    const isMine = ref.startsWith('u:');
    const swapBtn = (sale, entra) => isMine ? `<button class="ghost sm" data-sw="${esc(sale)}|${esc(entra)}">Aplicar</button>` : '';
    const draw = (plan, rec, fuente) => {
      out.innerHTML = `<p class="src ${fuente.ai ? 'ai' : ''}">${esc(fuente.t)}</p>
        <section class="sec"><h2>Cómo se juega</h2>
          ${plan.arquetipo ? `<p class="meta" style="margin:0 0 6px">Arquetipo: ${esc(plan.arquetipo)}</p>` : ''}
          <p class="summary">${esc(plan.resumen)}</p>
          <div class="phases">${[['Inicio', plan.inicio], ['Juego medio', plan.medio], ['Cierre', plan.final]].filter((x) => x[1]).map(([t, x]) => `<div class="ph"><h3>${t}</h3><p>${esc(x)}</p></div>`).join('')}</div>
          ${plan.clave && plan.clave.length ? `<p class="meta">Cartas clave: ${plan.clave.map((n) => (DB.get(n) ? link(DB.get(n).n) : esc(n))).join(', ')}</p>` : ''}
          ${plan.consejos && plan.consejos.length ? `<h3 class="h3">Consejos</h3><ul class="ul">${plan.consejos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        </section>
        <section class="sec two"><div><h3 class="h3">Fortalezas</h3><ul class="ul">${rec.fortalezas.map((x) => `<li>${esc(x)}</li>`).join('') || '<li>—</li>'}</ul></div><div><h3 class="h3">Debilidades</h3><ul class="ul">${rec.debilidades.map((x) => `<li>${esc(x)}</li>`).join('') || '<li>—</li>'}</ul></div></section>
        <section class="sec"><h2>Cambios sugeridos</h2><div class="list">${rec.cambios.map((x) => `<div class="row sw"><span><span class="out">−</span> ${link(x.sale.n)}</span><span><span class="in">+</span> ${link(x.entra.n)}</span><small>${esc(x.motivo)}</small>${swapBtn(x.sale.n, x.entra.n)}</div>`).join('') || '<p class="meta">Sin cambios sugeridos.</p>'}</div></section>
        <section class="sec"><h2>Agregar</h2><div class="list">${rec.agregar.map((x) => `<div class="row"><span>${link(x.c.n)}</span><span class="mana">${manaHTML(x.c.m)}</span><small>${esc(x.motivo)}${x.c.usd ? ' · desde US$' + esc(x.c.usd) : ''}</small>${isMine ? `<button class="ghost sm" data-ad="${esc(x.c.n)}">Agregar</button>` : ''}</div>`).join('') || '<p class="meta">—</p>'}</div></section>
        <section class="sec"><h2>Quitar</h2><div class="list">${rec.quitar.map((x) => `<div class="row"><span>${link(x.c.n)}</span><span class="mana">${manaHTML(x.c.m)}</span><small>${esc(x.motivo)}</small>${isMine ? `<button class="ghost sm" data-rm="${esc(x.c.n)}">Quitar</button>` : ''}</div>`).join('') || '<p class="meta">—</p>'}</div></section>
        ${isMine ? '' : `<div class="acts"><a class="btn ghost" href="#newdeck/${esc(ref)}">Copiar a mis mazos para editarlo</a></div>`}`;
      if (isMine) {
        const dd = getMine(ref.slice(2));
        const rm = (n) => { const i = dd.main.findIndex((x) => x[0] === n); if (i >= 0) { dd.main[i][1]--; if (dd.main[i][1] <= 0) dd.main.splice(i, 1); } };
        const ad = (n) => { const x = dd.main.find((y) => y[0] === n); if (x) x[1]++; else dd.main.push([n, 1]); };
        out.querySelectorAll('[data-sw]').forEach((b) => b.addEventListener('click', () => { const [s, e] = b.dataset.sw.split('|'); rm(s); ad(e); putMine(dd); b.disabled = true; b.textContent = 'Hecho'; App.toast('Cambio aplicado'); }));
        out.querySelectorAll('[data-ad]').forEach((b) => b.addEventListener('click', () => { ad(b.dataset.ad); putMine(dd); b.disabled = true; b.textContent = 'Hecho'; }));
        out.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { rm(b.dataset.rm); putMine(dd); b.disabled = true; b.textContent = 'Hecho'; }));
      }
    };
    const local = (t) => draw(planLocal(a), recomendaciones(a, { barato: o.barato }), { t, ai: false });
    if (!(App.aiOn && App.aiOn())) return local('Análisis sin conexión, calculado en el teléfono');
    const key = 'coach:' + (d.id || d.n) + ':' + listText(d).length + ':' + o.barato;
    const fromAI = (r) => {
      const inDeck = new Set([...a.rows.map((x) => x.c.n), ...a.cmd.map((c) => c.n)]);
      const get = (n) => DB.get(n);
      const rec = {
        fortalezas: r.fortalezas || [], debilidades: r.debilidades || [],
        cambios: (r.cambios || []).map((x) => ({ sale: get(x.sale), entra: get(x.entra), motivo: x.motivo })).filter((x) => x.sale && x.entra && inDeck.has(x.sale.n) && !inDeck.has(x.entra.n)),
        agregar: (r.agregar || []).map((x) => ({ c: get(x.nombre), motivo: x.motivo })).filter((x) => x.c && !inDeck.has(x.c.n)),
        quitar: (r.quitar || []).map((x) => ({ c: get(x.nombre), motivo: x.motivo })).filter((x) => x.c && inDeck.has(x.c.n)),
      };
      draw(r, rec, { t: 'Análisis de Claude', ai: true });
    };
    if (App.aiCache && App.aiCache[key]) return fromAI(App.aiCache[key]);
    out.innerHTML = '<div class="status"><div class="spin"></div>Claude está analizando el mazo (puede tardar un minuto)…</div>';
    coachAI(a, o).then((r) => { App.aiSave(key, r); if (location.hash.includes('coach/')) fromAI(r); })
      .catch((e) => { console.warn(e); local((App.aiErr ? App.aiErr(e) : 'No pude hablar con Claude.') + ' Este es el análisis del teléfono.'); });
  }

  function route(r, arg) {
    if (r === 'mydecks') return myDecksView(), true;
    if (r === 'mydeck') return myDeckView(arg), true;
    if (r === 'newdeck') return newDeckView(arg), true;
    if (r === 'coach') return coachView(arg), true;
    return false;
  }

  window.Coach = { route, segHTML, addToDeckHTML, bindAddToDeck, parseList, analyze, recomendaciones, planLocal };
})();
