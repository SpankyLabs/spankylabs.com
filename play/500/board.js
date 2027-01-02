// The ten fastest whole-game times: each player's best on every main level, added up from the game's own leaderboards.
// The database adds them up (supabase/016_game_totals.sql). If it cannot, this does, from the fifty fastest on each level.
// index.levels.json comes with each version of the game, so that asks for the levels as they are now.
(() => {
  const MAKER = 'SPANKYMCCRACKEN';
  const AT_ONCE = 6;
  const FRESH = 10000;
  // The game's own bots. Always marked as bots, and they never take a place from a player.
  const CLAUDES = { claude: 'Claude', claude_optimized: 'Claude Optimized' };
  const RIVALS = { cold_feet: 'Cold Feet', slow_thaw: 'Slow Thaw', lukewarm: 'Lukewarm', second_wind: 'Second Wind', snap_freeze: 'Snap Freeze', hot_streak: 'Hot Streak', flow_chaser: 'Flow Chaser', near_miss: 'Near Miss' };
  const BOTS = { ...CLAUDES, ...RIVALS };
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

  function add(kind, rank, name, under, time) {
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
    rows.append(li);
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
  const botRows = (levels) => Object.keys(BOTS).map((who) => ({ bot: true, rival: who in RIVALS, name: `${BOTS[who]} (a\u00a0bot)`, ticks: botTime(levels, who) })).filter((b) => b.ticks);

  function show({ all, players }, bots) {
    const maker = players.find((p) => p.name === MAKER && p.count === all);
    const others = players.filter((p) => p.name !== MAKER);
    const whole = others.filter((p) => p.count === all).sort((a, b) => a.ticks - b.ticks).slice(0, 10);
    const partial = others.filter((p) => p.count < all).sort((a, b) => b.count - a.count || a.ticks - b.ticks).slice(0, 10 - whole.length);
    rows.replaceChildren();
    if (maker) add('maker', '★', 'SpankyMcCracken', 'The time to beat, right now', clock(maker.ticks));
    if (!whole.length) add('part', '1', 'This spot is open', `Finish all ${all} levels and it's yours`, '–');
    let rank = 0;
    const rivals = bots.filter((b) => b.rival).sort((a, b) => b.ticks - a.ticks).slice(0, 10 - whole.length);
    for (const p of [...whole, ...bots.filter((b) => !b.rival), ...rivals].sort((a, b) => a.ticks - b.ticks)) {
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

  note.textContent = 'Adding up the times…';
  load();
  document.addEventListener('visibilitychange', () => document.hidden || load());
  setInterval(() => document.hidden || load(), 60000);
})();

// Count down to the end of January 31, 2027, US Central. Once it is over, say so at the top instead.
(() => {
  const ENDS = Date.parse('2027-02-01T00:00:00-06:00');
  const $ = (id) => document.getElementById(id);
  let clock = 0;
  const tick = () => {
    const left = Math.floor((ENDS - Date.now()) / 1000);
    $('timer').hidden = left <= 0;
    $('closed').hidden = left > 0;
    if (left <= 0) { clearInterval(clock); return; }
    const two = (n) => String(n).padStart(2, '0');
    $('t-d').textContent = Math.floor(left / 86400);
    $('t-h').textContent = two(Math.floor(left / 3600) % 24);
    $('t-m').textContent = two(Math.floor(left / 60) % 60);
    $('t-s').textContent = two(left % 60);
  };
  clock = setInterval(tick, 1000);
  tick();
})();
