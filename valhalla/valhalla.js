// Valhalla: every Bipolar leaderboard, by world and level, and levels made by players by their code.
// The list of worlds and levels (index.boards.json) comes with each version of the game. Another difficulty in it gets
// a switch here by itself. The place being looked at is in the address, so any board can be shared: #wilds, #magma, #ABC-DEF-GHJ.
(() => {
  'use strict';
  const MAKER = 'SPANKYMCCRACKEN';
  const CLAUDES = { claude: 'Claude', claude_optimized: 'Claude Optimized' };
  // Easier bots to chase. They fill the places nobody has taken yet, and every real player takes one of their rows.
  const RIVALS = { cold_feet: 'Cold Feet', slow_thaw: 'Slow Thaw', lukewarm: 'Lukewarm', second_wind: 'Second Wind', snap_freeze: 'Snap Freeze', hot_streak: 'Hot Streak', flow_chaser: 'Flow Chaser', near_miss: 'Near Miss' };
  const BOTS = { ...CLAUDES, ...RIVALS };
  const ROWS = 10;
  const LAND = { tutorial: 0, wilds: 1, ember: 2, frost: 3, astral: 4 };
  const SKIES = ['wilds', 'ember', 'frost', 'astral', 'fortress'];
  const AT_ONCE = 6;
  const FRESH = 50000;
  const AGAIN = 60000; // An open page asks for new times this often.
  const ENDS = Date.parse('2027-02-01T00:00:00-06:00');
  const $ = (id) => document.getElementById(id);
  let modes = [];
  let mode;
  let looking = 0;
  let quiet = false; // True while new times come in behind the ones on screen, so nothing flashes.
  // Up to three players or bots, whose times are shown side by side on every level. Kept in this browser only.
  const MOST_PINS = 3;
  let pins = [];
  try { pins = JSON.parse(localStorage.getItem('valhalla-pins') || '[]').filter((p) => typeof p === 'string').slice(0, MOST_PINS); } catch { /* Private windows may refuse. */ }
  const BOT = 'bot:';
  const pinName = (id) => id.startsWith(BOT) ? BOTS[id.slice(BOT.length)] || 'A bot' : shown(id);
  function pin(id) {
    pins = pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id].slice(-MOST_PINS);
    try { localStorage.setItem('valhalla-pins', JSON.stringify(pins)); } catch { /* Then they last until the page is closed. */ }
    return look(true);
  }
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
  // Every time one player has, so they can be compared with however far down the boards they are.
  const own = new Map();
  async function getOwn(name) {
    if (Date.now() - (own.get(name)?.at || 0) < FRESH) return;
    own.set(name, { ...own.get(name), at: Date.now() });
    try {
      const answer = await ask('game_times', { p_name: name });
      if (answer.times) own.set(name, { at: Date.now(), times: answer.times });
    } catch (err) { console.warn(err); } // The boards still have the fifty fastest.
  }
  async function boardsOf(levels) {
    await Promise.all(pins.filter((id) => !id.startsWith(BOT)).map(getOwn));
    const boards = [];
    let next = 0;
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (next < levels.length) { const i = next++; boards[i] = await boardOf(levels[i]); }
    }));
    return boards;
  }

  const mainLevels = () => mode.worlds.filter((w) => !w.is_extra).flatMap((w) => w.levels);
  const botRows = (levels) => Object.keys(BOTS).filter((who) => levels.length && levels.every((l) => l.bots?.[who]))
    .map((who) => ({ bot: true, rival: who in RIVALS, id: BOT + who, name: BOTS[who], ticks: levels.reduce((sum, l) => sum + l.bots[who], 0) }));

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

  const gapText = (ticks) => `${ticks < 0 ? '\u2212' : '+'}${clock(Math.abs(ticks))}`;
  const PIN = 'M9 2h6v2l-1 1v5l4 4v2h-5v6h-2v-6H6v-2l4-4V5L9 4z';
  function pinButton(id, into) {
    const b = el('button', 'pin', undefined, into);
    b.type = 'button';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', PIN);
    svg.append(path);
    b.append(svg);
    const is = pins.includes(id);
    el('span', '', is ? 'Pinned' : 'Pin', b);
    b.setAttribute('aria-pressed', String(is));
    b.setAttribute('aria-label', `Compare ${pinName(id)}`);
    b.title = is ? 'Stop comparing' : 'Compare their times side by side';
    b.dataset.pin = id;
    b.addEventListener('click', () => pin(id));
  }

  // One time for each pinned player, on a level or added up over a world. The fastest of them stands out, and the others say how far behind.
  function timeOf(id, levels, boards) {
    let ticks = 0;
    let done = 0;
    levels.forEach((l, i) => {
      const t = id.startsWith(BOT) ? l.bots?.[id.slice(BOT.length)] : (boards[i].find((r) => r.name === id)?.ticks ?? own.get(id)?.times?.[`${l.id}:${l.stamp}`]);
      if (t) { ticks += t; done += 1; }
    });
    return { ticks, done, whole: done === levels.length };
  }
  function showTimes(parts, into) {
    const cells = el('span', 'cells', undefined, into);
    const all = parts.filter((p) => p.whole).map((p) => p.ticks);
    const best = Math.min(...all);
    parts.forEach((p, i) => {
      const cell = el('span', 'time', p.whole ? clock(p.ticks) : p.done ? `${p.done} levels` : '–', cells);
      cell.dataset.who = pinName(pins[i]);
      if (!p.whole) cell.classList.add('none');
      else if (p.ticks === best && all.length > 1) cell.classList.add('best');
      else if (p.ticks > best) el('small', '', gapText(p.ticks - best), cell);
    });
  }
  function showPins() {
    const box = $('pins');
    box.replaceChildren();
    box.hidden = !pins.length;
    for (const id of pins) {
      const b = el('button', '', pinName(id), box);
      b.type = 'button';
      b.setAttribute('aria-label', `Stop comparing ${pinName(id)}`);
      el('span', '', '×', b);
      b.addEventListener('click', () => pin(id));
    }
  }

  function showRows({ whole, part = [], far = [] }, levels, count) {
    const rows = $('rows');
    rows.replaceChildren();
    const players = whole.slice().sort((a, b) => a.ticks - b.ticks);
    const best = players[0]?.ticks;
    let rank = 0;
    const add = (cls, place, name, under, time, gap, id) => {
      const li = el('li', cls, undefined, rows);
      el('span', 'rank', place, li);
      const who = el('span', 'who', name, li);
      if (cls === 'bot') el('b', 'tag', 'Bot', who);
      if (under) el('small', '', under, who);
      const at = el('span', 'time', time, li);
      if (gap) el('small', '', gap, at);
      if (id) { pinButton(id, li); if (pins.includes(id)) li.classList.add('pinned'); }
    };
    const bots = botRows(levels);
    const rivals = bots.filter((b) => b.rival).sort((a, b) => b.ticks - a.ticks).slice(0, Math.max(ROWS - players.length, 0));
    for (const p of [...players, ...bots.filter((b) => !b.rival), ...rivals].sort((a, b) => a.ticks - b.ticks || !!a.bot - !!b.bot)) {
      if (p.bot) { add('bot', '', p.name, '', clock(p.ticks), best && p.ticks !== best ? gapText(p.ticks - best) : '', p.id); continue; }
      rank += 1;
      add(['', 'first', 'second', 'third'][rank] || '', String(rank), shown(p.name), '', clock(p.ticks), rank > 1 ? gapText(p.ticks - best) : '', p.name);
    }
    for (const p of far) add('open', '', shown(p.name), '', clock(p.ticks), gapText(p.ticks - best), p.name);
    if (rank < 3) add('open', String(rank + 1), 'This place is open', '', '');
    for (const p of part.slice(0, 10)) add('open', '', shown(p.name), 'On the way', `${p.done} of ${count}`, '', p.name);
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
    if (quiet) return;
    // Keeps the page as tall as it was until the new times are in, so nothing jumps.
    $('board').style.minHeight = `${$('board').offsetHeight}px`;
    requestAnimationFrame(() => setTimeout(() => { $('board').style.minHeight = ''; }, 1500));
    $('rows').replaceChildren();
    $('levels').hidden = true;
    $('board-note').textContent = 'Getting the times…';
  }

  // With someone pinned, the whole game shows each world's total side by side.
  function showWorlds(worlds, boards) {
    const rows = $('level-rows');
    rows.replaceChildren();
    let from = 0;
    for (const w of worlds) {
      const b = el('button', '', undefined, rows);
      b.type = 'button';
      b.style.setProperty('--world', colorOf(w));
      el('span', 'who', w.name, b);
      showTimes(pins.map((id) => timeOf(id, w.levels, boards.slice(from, from + w.levels.length))), b);
      from += w.levels.length;
      b.addEventListener('click', () => go(w.id));
    }
    $('levels-title').textContent = 'Worlds';
    showPins();
    $('levels').hidden = false;
  }

  function showLevels(world, boards) {
    const rows = $('level-rows');
    rows.replaceChildren();
    $('levels-title').textContent = 'Levels';
    showPins();
    world.levels.forEach((l, i) => {
      const b = el('button', '', undefined, rows);
      b.type = 'button';
      const who = el('span', 'who', l.name, b);
      b.addEventListener('click', () => go(l.id));
      if (pins.length) { showTimes(pins.map((id) => timeOf(id, [l], [boards[i]])), b); return; }
      const top = boards[i][0];
      el('small', '', top ? shown(top.name) : 'No one yet', who);
      el('span', 'time', top ? clock(top.ticks) : '–', b);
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

  // New times for what is on screen. Someone typing or choosing a level is left alone.
  async function refresh() {
    if (document.hidden || !mode || $('find-text').value || $('who-text').value || $('level-rows').contains(document.activeElement) || $('tree').contains(document.activeElement)) return;
    await look(true, true);
  }

  // `isPin` is true when only the pins changed: the boards are known already, so the page must not jump or lose the focus.
  async function look(isPin = false, isQuiet = false) {
    const mine = ++looking;
    quiet = isQuiet;
    const focus = isPin ? document.activeElement?.dataset?.pin : null;
    const scroll = scrollY;
    const at = decodeURIComponent(location.hash.slice(1));
    const found = at ? find(at) : null;
    if (found && found.m !== mode) { mode = found.m; showModes(); }
    const code = found ? null : codeIn(at);
    const { w, l } = found || {};
    if (!quiet) {
      showTree(w, l);
      $('browse').setAttribute('aria-expanded', 'false');
    }
    try {
      if (l) {
        dress(l.name, w, { name: w.name, to: w.id });
        const top = await boardOf(l);
        if (mine !== looking) return;
        const people = pins.filter((id) => !id.startsWith(BOT) && !top.some((r) => r.name === id));
        await Promise.all(people.map(getOwn));
        if (mine !== looking) return;
        showRows({ whole: top, far: people.map((name) => ({ name, ticks: timeOf(name, [l], [top]).ticks })).filter((p) => p.ticks) }, [l]);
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
        if (pins.length) {
          const boards = pins.every((id) => id.startsWith(BOT)) ? levels.map(() => []) : await boardsOf(levels);
          if (mine !== looking) return;
          showWorlds(mode.worlds.filter((x) => !x.is_extra), boards);
        }
      }
      if (isPin) {
        scrollTo(0, scroll);
        [...document.querySelectorAll('[data-pin]')].find((b) => b.dataset.pin === focus)?.focus({ preventScroll: true });
      }
    } catch (err) {
      console.warn(err);
      if (mine === looking && !quiet) $('board-note').textContent = 'The times could not be loaded just now. They are also in the game, under Records.';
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

  // Any player by name, to compare with.
  let asked = 0;
  async function findPlayers() {
    const text = $('who-text').value.trim().toUpperCase();
    const mine = ++asked;
    const box = $('who-found');
    if (!text) { box.replaceChildren(); return; }
    let names = [];
    try { names = (await ask('game_find', { p_text: text })).names || []; } catch (err) {
      console.warn(err);
      for (const { board } of kept.values()) for (const r of await board.catch(() => [])) if (r.name.includes(text) && !names.includes(r.name)) names.push(r.name);
    }
    if (mine !== asked) return;
    const all = [...names.slice(0, 8), ...Object.keys(BOTS).filter((b) => BOTS[b].toUpperCase().includes(text)).map((b) => BOT + b)];
    box.replaceChildren();
    for (const id of all) {
      const b = el('button', '', pinName(id), box);
      b.type = 'button';
      if (id.startsWith(BOT)) el('b', 'tag', 'Bot', b);
      b.addEventListener('click', () => { $('who-text').value = ''; box.replaceChildren(); pinFound(id); });
    }
    if (!all.length) el('p', '', `Nobody called ${text} has a time yet`, box);
  }
  // Straight to their times beside everyone else's who is pinned.
  async function pinFound(id) {
    if (!pins.includes(id)) await pin(id);
    const row = [...document.querySelectorAll('#rows .pinned')].find((li) => li.querySelector('[data-pin]')?.dataset.pin === id);
    const to = $('levels').hidden ? row : $('levels');
    to?.scrollIntoView({ block: $('levels').hidden ? 'center' : 'start' });
  }
  let waiting = 0;
  $('who-text').addEventListener('input', () => { clearTimeout(waiting); waiting = setTimeout(findPlayers, 250); });
  $('who').addEventListener('submit', (e) => { e.preventDefault(); $('who-found').querySelector('button')?.click(); });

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
  // Back from a run in another tab: ask again at once.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { kept.clear(); refresh(); } });
  setInterval(refresh, AGAIN);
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
