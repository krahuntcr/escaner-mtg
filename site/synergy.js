// Motor de sinergias offline: reglas sobre el texto Oracle de cada carta.
// Cada tema tiene "da" (la carta aporta algo) y "quiere" (la carta se beneficia de eso).
// Una carta P hace sinergia con S si S da y P quiere, o P da y S quiere.
(function () {
  const R = (s) => new RegExp(s, 'i');
  const has = (k) => (c) => c.k.some((x) => x.toLowerCase() === k);
  const txt = (re) => (c) => re.test(c._tx);
  const or = (...fs) => (c) => fs.some((f) => f(c));
  const isType = (t) => (c) => c.ty.includes(t);

  const TEMAS = [
    { id: 'vida', label: 'Ganar vidas', por: 'Gana vidas y esta carta se beneficia de eso',
      da: or(has('lifelink'), txt(R("\\byou gain (\\d+|x|that much|life)|\\bgain \\d+ life|gains? lifelink|its controller gains life"))),
      quiere: txt(R('whenever you gain life|if you would gain life|you gained life this turn|each time you gain life|gained life|40 or more life')) },
    { id: 'contadores', label: 'Contadores +1/+1', por: 'Multiplica o aprovecha los contadores +1/+1',
      da: txt(R('\\+1/\\+1 counters?')),
      quiere: txt(R('proliferate|if one or more \\+1/\\+1 counters would be put|counters would be put|twice that many of those counters|that many plus one|with a \\+1/\\+1 counter on it|had a \\+1/\\+1 counter|for each \\+1/\\+1 counter|creatures? you control with counters')) },
    { id: 'fichas', label: 'Fichas', por: 'Duplica o aprovecha las fichas que creas',
      da: txt(R('\\bcreate\\b[^.]*\\btokens?\\b')),
      quiere: txt(R('twice that many of those tokens|whenever (one or more |a |another )?(nontoken )?(creature )?tokens?|tokens you control|\\bpopulate\\b|for each creature you control|creatures you control get \\+')) },
    { id: 'entrar', label: 'Efectos al entrar', por: 'Hace que sus habilidades al entrar se repitan',
      da: txt(R('when (~|this creature|this permanent|this artifact|this enchantment)( enters| enters the battlefield)')),
      quiere: txt(R('exile [^.]*(you control|you own)[^.]*(then return|return (it|that card|them|those cards) to the battlefield)|triggers an additional time|blink|flicker')) },
    { id: 'sacrificio', label: 'Sacrificio', por: 'Sacrifica criaturas y otra carta saca provecho cuando mueren',
      da: txt(R('sacrifice (a|another|an?|x|one or more|two) (other )?(creature|artifact|permanent)s?\\b|\\bsacrifice a creature:')),
      quiere: txt(R('whenever (~|a|another|one or more)( other)?( nontoken)? creatures?( you control)?( or another creature)? (dies|die)|whenever ~ or another creature dies')) },
    { id: 'hechizos', label: 'Instantáneos y conjuros', por: 'Se potencia cada vez que lanzas instantáneos o conjuros',
      da: or(isType('Instant'), isType('Sorcery')),
      quiere: or(has('prowess'), has('magecraft'), txt(R('whenever you cast (an instant|a noncreature|your second|an instant or sorcery)|instant and sorcery spells you cast'))) },
    { id: 'cementerio', label: 'Cementerio', por: 'Llena el cementerio o juega desde él',
      da: or(has('mill'), has('surveil'), has('dredge'), txt(R('\\bmill\\b|\\bdiscard (a|two|your hand)'))),
      quiere: txt(R('from your graveyard|cards? in your graveyard|\\bflashback\\b|\\bescape\\b|\\bdelve\\b|threshold|delirium')) },
    { id: 'artefactos', label: 'Artefactos', por: 'Aporta o aprovecha artefactos',
      da: or(isType('Artifact'), txt(R('create [^.]*(treasure|clue|food|artifact)[^.]*token'))),
      quiere: txt(R('whenever (an|another|one or more) (nontoken )?artifacts?|artifacts? you control|for each artifact|metalcraft|affinity for artifacts')) },
    { id: 'encantamientos', label: 'Encantamientos', por: 'Aporta o aprovecha encantamientos',
      da: isType('Enchantment'),
      quiere: or(has('constellation'), txt(R('whenever (an|another) enchantment|enchantments? you control|for each enchantment'))) },
    { id: 'tierras', label: 'Aterrizaje', por: 'Pone tierras extra y otra carta se dispara con eso',
      da: txt(R('play an additional land|search your library for [^.]*lands? cards?[^.]*(battlefield|hand)|put [^.]*lands? cards?[^.]*onto the battlefield')),
      quiere: or(has('landfall'), txt(R('whenever a land( you control)? enters'))) },
    { id: 'robar', label: 'Robar cartas', por: 'Roba cartas y otra carta se beneficia de eso',
      da: txt(R('\\bdraws? (a|two|three|four|x|\\d+) cards?')),
      quiere: txt(R('whenever you draw|second card each turn|draw your second')) },
    { id: 'combate', label: 'Más daño', por: 'Le da más daño o daño doble, lo que multiplica su efecto',
      da: or(has('lifelink'), has('deathtouch'), has('infect'), has('toxic')),
      quiere: txt(R('(gains?|have|has) (double strike|trample)|double strike|gets? \\+[2-9x]/\\+\\d|double (the|that) damage|\\bfights?\\b')) },
  ];

  const KW_APOYO = ['flying', 'lifelink', 'deathtouch', 'vigilance', 'trample', 'first strike', 'double strike', 'menace', 'haste', 'reach', 'defender', 'indestructible'];

  function prep(c) {
    if (c._tx != null) return;
    let t = c.x || '';
    const nm = c.n.split(' // ')[0];
    const short = nm.split(',')[0];
    t = t.split(nm).join('~');
    if (short.length > 3 && short !== nm) t = t.split(short).join('~');
    c._tx = t.replace(/this (creature|permanent)/gi, '~');
  }

  let tiposCriatura = null;
  function tipos(db) {
    if (tiposCriatura) return tiposCriatura;
    const s = new Set();
    for (const c of db) if (c.ty.includes('Creature') || c.ty.includes('Kindred') || c.ty.includes('Tribal')) c.st.forEach((x) => s.add(x));
    return (tiposCriatura = s);
  }
  const plural = (t) => (/(s|sh|ch|x)$/.test(t) ? t + 'es' : /f$/.test(t) ? t.slice(0, -1) + 'ves' : t + 's');

  function tiposMencionados(c, set) {
    const out = new Set();
    for (const w of (c._tx.match(/\b[A-Z][a-z]+(?:folk)?\b/g) || [])) {
      if (set.has(w)) out.add(w);
      else if (w.endsWith('s') && set.has(w.slice(0, -1))) out.add(w.slice(0, -1));
      else if (w.endsWith('es') && set.has(w.slice(0, -2))) out.add(w.slice(0, -2));
      else if (w.endsWith('ves') && set.has(w.slice(0, -3) + 'f')) out.add(w.slice(0, -3) + 'f');
    }
    return out;
  }

  // opts: { colores: bool (solo identidad de color de la carta), commander: bool, max: n }
  function sinergias(S, db, opts) {
    opts = Object.assign({ colores: true, commander: true, max: 12 }, opts);
    prep(S);
    const sci = new Set(S.ci.split(''));
    const ok = (P) => {
      if (P === S || P.fn || P.nl) return false;
      if (P.ty.includes('Land') && /Basic/.test(P.t)) return false;
      if (opts.commander && !P.cl) return false;
      if (opts.colores && sci.size && ![...P.ci].every((x) => sci.has(x))) return false;
      return true;
    };
    const rank = (P) => P.er || 999999;
    const grupos = [];
    const pool = db.filter(ok);
    pool.forEach(prep);

    // Más copias (cartas que se refieren a su propio nombre)
    if (/named ~|any number of cards named/i.test(S._tx)) {
      grupos.push({ id: 'copias', label: 'Más copias de sí misma', por: 'Esta carta mejora con otras copias de la misma carta', cartas: [S], nota: 'Juega varias copias: cada una que entra fortalece a las demás.' });
    }

    for (const T of TEMAS) {
      const sDa = T.da(S), sQuiere = T.quiere(S);
      if (!sDa && !sQuiere) continue;
      const res = pool.filter((P) => (sDa && T.quiere(P)) || (sQuiere && T.da(P)));
      if (!res.length) continue;
      res.sort((a, b) => {
        const fa = sDa && T.quiere(a) ? 0 : 1, fb = sDa && T.quiere(b) ? 0 : 1; // primero los que "pagan"
        return fa - fb || rank(a) - rank(b);
      });
      grupos.push({ id: T.id, label: T.label, por: T.por, cartas: res.slice(0, opts.max), total: res.length });
    }

    // Tribus
    const set = tipos(db);
    const propios = S.st.filter((x) => set.has(x));
    for (const tipo of propios) {
      const re = new RegExp('\\b(' + tipo + '|' + plural(tipo) + ')\\b');
      const res = pool.filter((P) => re.test(P._tx));
      const mismos = pool.filter((P) => P.st.includes(tipo) && !re.test(P._tx));
      const all = res.sort((a, b) => rank(a) - rank(b)).concat(mismos.sort((a, b) => rank(a) - rank(b)));
      if (all.length) grupos.push({ id: 'tribu-' + tipo, label: 'Tribu ' + tipo, por: 'Cartas que apoyan o comparten el tipo ' + tipo, cartas: all.slice(0, opts.max), total: all.length });
    }
    for (const tipo of tiposMencionados(S, set)) {
      if (propios.includes(tipo)) continue;
      const all = pool.filter((P) => P.st.includes(tipo)).sort((a, b) => rank(a) - rank(b));
      if (all.length) grupos.push({ id: 'tribu-' + tipo, label: 'Criaturas ' + tipo, por: 'Esta carta beneficia a las criaturas de tipo ' + tipo, cartas: all.slice(0, opts.max), total: all.length });
    }

    // Apoyo para sus palabras clave
    for (const kw of S.k.map((k) => k.toLowerCase()).filter((k) => KW_APOYO.includes(k))) {
      const re = new RegExp('(creatures?|permanents?) (you control )?with ' + kw + '|' + kw + ' (creatures )?you control', 'i');
      const res = pool.filter((P) => re.test(P._tx)).sort((a, b) => rank(a) - rank(b));
      const nom = (window.GLOSARIO[kw] || [kw])[0];
      if (res.length) grupos.push({ id: 'kw-' + kw, label: 'Apoyo para ' + nom, por: 'Beneficia a criaturas con ' + nom.toLowerCase(), cartas: res.slice(0, opts.max), total: res.length });
    }
    return grupos;
  }

  window.Sinergias = { sinergias, prep, TEMAS };
})();
