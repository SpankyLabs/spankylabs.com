// The ten fastest whole-game times: each player's best on every main level, added up from the game's own leaderboards.
// The database adds them up (supabase/016_game_totals.sql). If it cannot, this does, from the fifty fastest on each level.
// index.levels.json comes with each version of the game, so that asks for the levels as they are now.
(() => {
  const MAKER = 'SPANKYMCCRACKEN';
  const AT_ONCE = 6;
  const FRESH = 120000;
  // The game's own bots. Always marked as bots, and they never take a place from a player.
  const BOTS = { claude: 'Claude', claude_optimized: 'Claude Optimized' };
  const levelList = fetch('/play/game/index.levels.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(`levels ${r.status}`); return r.json(); });
  levelList.catch(() => {});
  const rows = document.getElementById('board-rows');
  const note = document.getElementById('board-note');
  let loadedAt = 0;
  let busy = false;

  const clock = (ticks) => {
    const all = Math.floor(ticks * 100 / 60);
    const two = (n) => String(n).padStart(2, '0');
    return `${Math.floor(all / 6000)}:${two(Math.floor(all / 100) % 60)}.${two(all % 100)}`;
  };

  function add(kind, rank, name, under, time, into = rows) {
    const li = document.createElement('li');
    li.className = kind;
    const put = (tag, cls, text, into) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      el.textContent = text;
      into.append(el);
      return el;
    };
    put('span', 'rank', rank, li);
    const who = put('span', 'name', name, li);
    if (under) put('small', '', under, who);
    put('span', 'time', time, li);
    into.append(li);
  }

  async function getBoard(site, level) {
    const answer = await fetch(`${site.url}/rest/v1/rpc/game_board`, {
      method: 'POST', headers: { apikey: site.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_level: level.id, p_stamp: level.stamp, p_key: null }) });
    if (!answer.ok) throw new Error(`leaderboard ${answer.status}`);
    return (await answer.json()).top;
  }

  async function getTotals() {
    try {
      const site = await (await fetch('/config.json', { cache: 'no-cache' })).json();
      const answer = await fetch(`${site.url}/rest/v1/rpc/game_totals`, {
        method: 'POST', headers: { apikey: site.anonKey, 'Content-Type': 'application/json' }, body: '{}' });
      const sums = answer.ok ? await answer.json() : null;
      if (sums && sums.levels > 0) {
        const all = sums.levels;
        const maker = sums.maker ? [{ name: MAKER, count: all, ticks: sums.maker }] : [];
        return { all, players: [...maker, ...sums.whole.map((p) => ({ ...p, count: all })), ...sums.part.map((p, i) => ({ name: p.name, count: p.done, ticks: i }))] };
      }
    } catch (err) {
      console.warn(err);
    }
    return addUp();
  }

  async function addUp() {
    const [site, levels] = await Promise.all(['/config.json', '/play/game/index.levels.json'].map(async (file) => {
      const answer = await fetch(file, { cache: 'no-cache' });
      if (!answer.ok) throw new Error(`${file} ${answer.status}`);
      return answer.json();
    }));
    const players = new Map();
    const waiting = [...levels];
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (waiting.length) {
        for (const run of await getBoard(site, waiting.shift())) {
          const sum = players.get(run.name) || { name: run.name, count: 0, ticks: 0 };
          sum.count += 1;
          sum.ticks += run.ticks;
          players.set(run.name, sum);
        }
      }
    }));
    return { all: levels.length, players: [...players.values()] };
  }

  // What a bot takes for all these levels, or null if it has not finished one of them.
  const botTime = (levels, who) => levels.length && levels.every((l) => l.bots?.[who]) ? levels.reduce((sum, l) => sum + l.bots[who], 0) : null;
  const botRows = (levels) => Object.keys(BOTS).map((who) => ({ bot: true, name: `${BOTS[who]} (a\u00a0bot)`, ticks: botTime(levels, who) })).filter((b) => b.ticks);

  function show({ all, players }, bots) {
    const maker = players.find((p) => p.name === MAKER && p.count === all);
    const others = players.filter((p) => p.name !== MAKER);
    const whole = others.filter((p) => p.count === all).sort((a, b) => a.ticks - b.ticks).slice(0, 10);
    const partial = others.filter((p) => p.count < all).sort((a, b) => b.count - a.count || a.ticks - b.ticks).slice(0, 10 - whole.length);
    rows.replaceChildren();
    if (maker) add('maker', '★', 'SpankyMcCracken', 'The time to beat, right now', clock(maker.ticks));
    if (!whole.length) add('part', '1', 'This spot is open', `Finish all ${all} levels and it's yours`, '–');
    let rank = 0;
    for (const p of [...whole, ...bots].sort((a, b) => a.ticks - b.ticks)) {
      if (p.bot) add('bot', '', p.name, 'Watch its runs in the game', clock(p.ticks));
      else add('', String(++rank), p.name, maker && p.ticks < maker.ticks ? 'Faster than SpankyMcCracken' : '', clock(p.ticks));
    }
    for (const p of partial) add('part', '', p.name, 'On the way', `${p.count} of ${all} levels`);
    note.textContent = "Live from the game's leaderboards. Best times on every main level, added up.";
  }

  async function load() {
    if (busy || Date.now() - loadedAt < FRESH) return;
    busy = true;
    try {
      show(await getTotals(), botRows(await levelList.catch(() => [])));
      loadedAt = Date.now();
    } catch (err) {
      console.warn(err);
      if (!rows.children.length) note.textContent = 'The live times could not be loaded just now. They are also in the game, under Records.';
    }
    busy = false;
  }

  // One level at a time: everyone's best on it, with the bots beside them.
  const pick = document.getElementById('level-pick');
  const levelRows = document.getElementById('level-rows');
  const levelNote = document.getElementById('level-note');
  let asked = 0;

  async function showLevel() {
    const mine = ++asked;
    const level = (await levelList).find((l) => l.id === pick.value);
    levelNote.textContent = 'Getting the times…';
    try {
      const site = await (await fetch('/config.json', { cache: 'no-cache' })).json();
      const top = await getBoard(site, level);
      if (mine !== asked) return;
      levelRows.replaceChildren();
      let rank = 0;
      for (const p of [...top.slice(0, 10), ...botRows([level])].sort((a, b) => a.ticks - b.ticks)) {
        if (p.bot) add('bot', '', p.name, '', clock(p.ticks), levelRows);
        else add(p.name === MAKER ? 'maker' : '', String(++rank), p.name === MAKER ? 'SpankyMcCracken' : p.name, '', clock(p.ticks), levelRows);
      }
      levelNote.textContent = 'Finish it in the game and your time goes here.';
    } catch (err) {
      console.warn(err);
      if (mine === asked) levelNote.textContent = 'The times could not be loaded just now. They are also in the game, under Records.';
    }
  }

  levelList.then((levels) => {
    if (!levels.every((l) => l.name)) return;
    pick.replaceChildren(...levels.map((l) => new Option(l.name, l.id)));
    pick.addEventListener('change', showLevel);
    document.getElementById('one-level').hidden = false;
    showLevel();
  }).catch((err) => console.warn(err));

  note.textContent = 'Adding up the times…';
  load();
  document.addEventListener('visibilitychange', () => document.hidden || load());
})();

// Say so at the top once entries have closed.
if (Date.now() >= Date.parse("2027-01-01T00:00:00-06:00")) document.getElementById("closed").hidden = false;
