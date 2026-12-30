// Valhalla: every Bipolar leaderboard, by world and level, and levels made by players by their code.
// The list of worlds and levels (index.boards.json) comes with each version of the game. Another difficulty in it gets
// a switch here by itself. The place being looked at is in the address, so any board can be shared: #wilds, #magma, #ABC-DEF-GHJ.
(() => {
  'use strict';
  const MAKER = 'SPANKYMCCRACKEN';
  const BOTS = { claude: 'Claude', claude_optimized: 'Claude Optimized' };
  const LAND = { tutorial: 0, wilds: 1, ember: 2, frost: 3, astral: 4 };
  const SKIES = ['wilds', 'ember', 'frost', 'astral', 'fortress'];
  const AT_ONCE = 6;
  const FRESH = 60000;
  const ENDS = Date.parse('2027-01-01T00:00:00-06:00');
  const $ = (id) => document.getElementById(id);
  let modes = [];
  let mode;
  let looking = 0;
  const kept = new Map();

  const clock = (ticks) => {
    const all = Math.floor(ticks * 100 / 60);
    const two = (n) => String(n).padStart(2, '0');
    const minutes = Math.floor(all / 6000);
    return `${minutes ? `${minutes}:${two(Math.floor(all / 100) % 60)}` : Math.floor(all / 100)}.${two(all % 100)}`;
  };
  const shown = (name) => name === MAKER ? 'SpankyMcCracken' : name;
  const pretty = (code) => code.replace(/(...)(?=.)/g, '$1-');
  const el = (tag, cls, text, into) => {
    const made = document.createElement(tag);
    if (cls) made.className = cls;
    if (text !== undefined) made.textContent = text;
    if (into) into.append(made);
    return made;
  };

  const site = fetch('/config.json', { cache: 'no-cache' }).then((r) => r.json());
  async function ask(what, body) {
    const { url, anonKey } = await site;
    const answer = await fetch(`${url}/rest/v1/rpc/${what}`, {
      method: 'POST', headers: { apikey: anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!answer.ok) throw new Error(`${what} ${answer.status}`);
    return answer.json();
  }
  // Each board is asked for once a minute at most.
  function boardOf(level) {
    const known = kept.get(level.id);
    if (known && Date.now() - known.at < FRESH) return known.board;
    const board = ask('game_board', { p_level: level.id, p_stamp: level.stamp, p_key: null }).then((a) => {
      if (!Array.isArray(a.top)) throw new Error(a.error || 'no board');
      return a.top;
    });
    kept.set(level.id, { at: Date.now(), board });
    board.catch(() => kept.delete(level.id));
    return board;
  }
  async function boardsOf(levels) {
    const boards = [];
    let next = 0;
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (next < levels.length) { const i = next++; boards[i] = await boardOf(levels[i]); }
    }));
    return boards;
  }

  const mainLevels = () => mode.worlds.filter((w) => !w.is_extra).flatMap((w) => w.levels);
  const botRows = (levels) => Object.keys(BOTS).filter((who) => levels.length && levels.every((l) => l.bots?.[who]))
    .map((who) => ({ bot: true, name: `${BOTS[who]} (a\u00a0bot)`, ticks: levels.reduce((sum, l) => sum + l.bots[who], 0) }));

  // Everyone with a time on all of these levels, and then who is still on the way.
  function addUp(levels, boards) {
    const sums = new Map();
    for (const run of boards.flat()) {
      const sum = sums.get(run.name) || { name: run.name, done: 0, ticks: 0 };
      sum.done += 1;
      sum.ticks += run.ticks;
      sums.set(run.name, sum);
    }
    const all = [...sums.values()];
    return { whole: all.filter((p) => p.done === levels.length), part: all.filter((p) => p.done < levels.length).sort((a, b) => b.done - a.done || a.ticks - b.ticks) };
  }
  async function wholeGame() {
    if (mode === modes[0]) {
      try {
        const sums = await ask('game_totals', {});
        if (sums && sums.levels > 0) return { whole: [...(sums.maker ? [{ name: MAKER, ticks: sums.maker }] : []), ...sums.whole], part: sums.part };
      } catch (err) { console.warn(err); }
    }
    const levels = mainLevels();
    return addUp(levels, await boardsOf(levels));
  }

  function showRows({ whole, part = [] }, levels, count) {
    const rows = $('rows');
    rows.replaceChildren();
    const players = whole.slice().sort((a, b) => a.ticks - b.ticks);
    const best = players[0]?.ticks;
    let rank = 0;
    const add = (cls, place, name, under, time, gap) => {
      const li = el('li', cls, undefined, rows);
      el('span', 'rank', place, li);
      const who = el('span', 'who', name, li);
      if (under) el('small', '', under, who);
      const at = el('span', 'time', time, li);
      if (gap) el('small', '', gap, at);
    };
    for (const p of [...players, ...botRows(levels)].sort((a, b) => a.ticks - b.ticks || !!a.bot - !!b.bot)) {
      if (p.bot) { add('bot', '', p.name, '', clock(p.ticks)); continue; }
      rank += 1;
      add(['', 'first', 'second', 'third'][rank] || '', String(rank), shown(p.name), '', clock(p.ticks), rank > 1 ? `+${clock(p.ticks - best)}` : '');
    }
    if (rank < 3) add('open', String(rank + 1), 'This place is open', '', '');
    for (const p of part.slice(0, 10)) add('open', '', shown(p.name), 'On the way', `${p.done} of ${count}`);
  }

  // Another difficulty's worlds can say whose pictures they share with `land`.
  const landOf = (world) => world?.land || world?.id;
  function mark(world, into) {
    const m = el('span', 'mark', undefined, into);
    m.setAttribute('aria-hidden', 'true');
    const land = landOf(world);
    if (!world || land === 'fortress') m.classList.add('hall-mark');
    else if (land in LAND) m.style.setProperty('--at', LAND[land]);
    else m.classList.add(land === 'targets' ? 'target' : 'riddle');
  }
  const colorOf = (world) => /^[0-9a-f]{6}$/i.test(world?.color || '') ? `#${world.color}` : '#ffd36e';
  // On a phone the list is above the times, so choosing something moves down to them.
  const go = (to) => {
    if (location.hash.slice(1) === to) look(); else location.hash = to;
    $('browse').setAttribute('aria-expanded', 'false'); // Before measuring, because the list folding away moves the times up.
    if ($('board').getBoundingClientRect().top < 0 || matchMedia('(max-width:820px)').matches) $('board').scrollIntoView();
    $('board-title').focus({ preventScroll: true });
  };

  // The worlds, each in its own color. The one being looked at shows its levels.
  function showTree(world, level) {
    const tree = $('tree');
    const had = tree.contains(document.activeElement) ? document.activeElement.dataset.to : null;
    tree.replaceChildren();
    const row = (cls, to, text, count, w, into) => {
      const b = el('button', cls, undefined, into);
      b.type = 'button';
      b.dataset.to = to;
      b.style.setProperty('--own', colorOf(w));
      if (cls === 'world') mark(w, b);
      el('span', '', text, b);
      if (count) el('span', '', count, b);
      b.addEventListener('click', () => go(to));
      return b;
    };
    const current = (b, is) => { if (is) b.setAttribute('aria-current', 'true'); };
    current(row('world', '', 'Whole game', String(mainLevels().length), null, tree), !world && !level);
    let wasExtra = false;
    for (const w of mode.worlds) {
      if (w.is_extra && !wasExtra) el('p', 'label', 'Mini-games', tree);
      wasExtra = w.is_extra;
      const group = el('div', 'group', undefined, tree);
      const b = row('world', w.id, w.name, String(w.levels.length), w, group);
      b.setAttribute('aria-expanded', String(w === world));
      current(b, w === world && !level);
      if (w === world) for (const l of w.levels) current(row('level', l.id, l.name, '', w, group), l === level);
    }
    if (had !== null) [...tree.querySelectorAll('button')].find((b) => b.dataset.to === had)?.focus();
    $('browse').textContent = level?.name || world?.name || 'Whole game';
  }

  function dress(title, world, up) {
    $('board-title').textContent = title;
    document.title = `${title} · Valhalla`;
    document.body.style.setProperty('--world', colorOf(world));
    const land = landOf(world);
    const sky = SKIES.includes(land) ? land : ['tutorial', 'targets'].includes(land) ? 'wilds' : land === 'puzzles' ? 'astral' : 'fortress';
    $('board').style.setProperty('--sky', `url(/valhalla/art/${sky}.jpg)`);
    $('up').hidden = !up;
    if (up) { $('up').textContent = `‹ ${up.name}`; $('up').onclick = () => go(up.to); }
    $('rows').replaceChildren();
    $('levels').hidden = true;
    $('board-note').textContent = 'Getting the times…';
  }

  function showLevels(world, boards) {
    const rows = $('level-rows');
    rows.replaceChildren();
    world.levels.forEach((l, i) => {
      const b = el('button', '', undefined, rows);
      b.type = 'button';
      const who = el('span', 'who', l.name, b);
      const top = boards[i][0];
      el('small', '', top ? shown(top.name) : 'No one yet', who);
      el('span', 'time', top ? clock(top.ticks) : '–', b);
      b.addEventListener('click', () => go(l.id));
    });
    $('levels').hidden = false;
  }

  const codeIn = (text) => {
    const from = /[?&#]level=([^&#]+)/.exec(text);
    const code = (from ? from[1] : text).replace(/[\s-]/g, '').toUpperCase();
    return /^[2-9A-HJ-NP-Z]{9}$/.test(code) ? code : null;
  };
  const find = (id) => {
    for (const m of modes) for (const w of m.worlds) {
      if (w.id === id) return { m, w };
      const l = w.levels.find((x) => x.id === id);
      if (l) return { m, w, l };
    }
    return null;
  };

  async function look() {
    const mine = ++looking;
    const at = decodeURIComponent(location.hash.slice(1));
    const found = at ? find(at) : null;
    if (found && found.m !== mode) { mode = found.m; showModes(); }
    const code = found ? null : codeIn(at);
    const { w, l } = found || {};
    showTree(w, l);
    $('browse').setAttribute('aria-expanded', 'false');
    try {
      if (l) {
        dress(l.name, w, { name: w.name, to: w.id });
        const top = await boardOf(l);
        if (mine !== looking) return;
        showRows({ whole: top }, [l]);
        $('board-note').textContent = top.length ? `Fastest in ${w.name}` : 'Nobody has a time here yet.';
      } else if (w) {
        dress(w.name, w, { name: 'Whole game', to: '' });
        const boards = await boardsOf(w.levels);
        if (mine !== looking) return;
        showRows(addUp(w.levels, boards), w.levels, w.levels.length);
        showLevels(w, boards);
        $('board-note').textContent = `World total: best times on all ${w.levels.length} levels`;
      } else if (code) {
        $('browse').textContent = pretty(code);
        dress(pretty(code), null, { name: 'Whole game', to: '' });
        const level = await ask('game_level', { p_code: code });
        if (mine !== looking) return;
        if (level.error) { $('board-note').textContent = 'There is no level with this code.'; return; }
        const top = await boardOf({ id: code, stamp: level.stamp });
        if (mine !== looking) return;
        dress(level.name, null, { name: 'Whole game', to: '' });
        showRows({ whole: top }, []);
        $('board-note').textContent = `Made by ${shown(level.author)} · ${pretty(code)}`;
      } else {
        const levels = mainLevels();
        dress('Whole game', null, null);
        const sums = await wholeGame();
        if (mine !== looking) return;
        showRows(sums, levels, levels.length);
        $('board-note').textContent = `Best times on all ${levels.length} levels`;
      }
    } catch (err) {
      console.warn(err);
      if (mine === looking) $('board-note').textContent = 'The times could not be loaded just now. They are also in the game, under Records.';
    }
  }

  // Names from the list as they are typed, and any level made by a player by its code.
  const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  function matches(text) {
    const want = plain(text);
    if (!want) return [];
    return mode.worlds.flatMap((w) => [{ w, name: w.name, to: w.id }, ...w.levels.map((l) => ({ w, name: l.name, to: l.id }))]).filter((x) => plain(x.name).includes(want))
      .sort((a, b) => plain(b.name).startsWith(want) - plain(a.name).startsWith(want));
  }
  function typed() {
    const text = $('find-text').value.trim();
    $('find-note').textContent = '';
    if (!text) { const f = find(decodeURIComponent(location.hash.slice(1))); showTree(f?.w, f?.l); $('browse').setAttribute('aria-expanded', 'false'); return; }
    const tree = $('tree');
    tree.replaceChildren();
    $('browse').setAttribute('aria-expanded', 'true');
    const code = codeIn(text);
    const all = matches(text).slice(0, 12).map((x) => ({ ...x, label: x.name }));
    if (code) all.push({ w: null, label: `Level ${pretty(code)}`, to: pretty(code) });
    for (const x of all) {
      const b = el('button', 'world', undefined, tree);
      b.type = 'button';
      b.style.setProperty('--own', colorOf(x.w));
      mark(x.w, b);
      el('span', '', x.label, b);
      b.addEventListener('click', () => { $('find-text').value = ''; go(x.to); });
    }
    if (!all.length) $('find-note').textContent = 'No level by that name. Codes have nine letters and numbers.';
  }

  function showModes() {
    const box = $('modes');
    box.hidden = modes.length < 2;
    box.replaceChildren(...modes.map((m) => {
      const b = el('button', '', m.name);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(m === mode));
      b.addEventListener('click', () => { mode = m; showModes(); go(''); });
      return b;
    }));
  }

  if (Date.now() < ENDS) $('prize').hidden = false;
  $('browse').addEventListener('click', () => $('browse').setAttribute('aria-expanded', String($('browse').getAttribute('aria-expanded') !== 'true')));
  $('find-text').addEventListener('input', typed);
  $('find').addEventListener('submit', (e) => { e.preventDefault(); $('tree').querySelector('button')?.click(); });
  addEventListener('hashchange', () => { $('find-text').value = ''; $('find-note').textContent = ''; look(); });
  document.addEventListener('visibilitychange', () => document.hidden || !mode || $('find-text').value || look());
  fetch('/play/game/index.boards.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(`boards ${r.status}`); return r.json(); }).then((list) => {
    modes = list.modes;
    mode = modes[0];
    showModes();
    look();
  }).catch((err) => {
    console.warn(err);
    $('board-note').textContent = 'The leaderboards could not be loaded just now. They are also in the game, under Records.';
  });
})();
