// The ten fastest whole-game times: each player's best on every main level, added up from the game's own leaderboards.
// The database adds them up (supabase/016_game_totals.sql). If it cannot, this does, from the fifty fastest on each level.
// index.levels.json comes with each version of the game, so that asks for the levels as they are now.
(() => {
  const MAKER = 'SPANKYMCCRACKEN';
  const AT_ONCE = 6;
  const FRESH = 120000;
  // Goals to chase while there is room in the top 10. They are bosses, not players, and are always marked as goals.
  const GOALS = [['The Imbalance', 17], ['Magma Wyrm', 19], ['Mirror Knight', 22], ['Frost Minotaur', 26], ['Rootmother', 32]].map(([name, minutes]) => ({ name, goal: true, ticks: minutes * 3600 }));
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

  function show({ all, players }) {
    const maker = players.find((p) => p.name === MAKER && p.count === all);
    const others = players.filter((p) => p.name !== MAKER);
    const whole = others.filter((p) => p.count === all).sort((a, b) => a.ticks - b.ticks).slice(0, 10);
    const partial = others.filter((p) => p.count < all).sort((a, b) => b.count - a.count || a.ticks - b.ticks).slice(0, 10 - whole.length);
    rows.replaceChildren();
    if (maker) add('maker', '★', 'SpankyMcCracken', 'The time to beat, right now', clock(maker.ticks));
    if (!whole.length) add('part', '1', 'This spot is open', `Finish all ${all} levels and it's yours`, '–');
    let rank = 0;
    for (const p of [...whole, ...GOALS.slice(0, 10 - whole.length)].sort((a, b) => a.ticks - b.ticks)) {
      if (p.goal) add('goal', '', `Beat ${p.name}`, 'Goal time', clock(p.ticks));
      else add('', String(++rank), p.name, maker && p.ticks < maker.ticks ? 'Faster than SpankyMcCracken' : '', clock(p.ticks));
    }
    for (const p of partial) add('part', '', p.name, 'On the way', `${p.count} of ${all} levels`);
    note.textContent = "Live from the game's leaderboards. Best times on every main level, added up." + (whole.length < 10 ? " Gold rows are goals, not players." : "");
  }

  async function load() {
    if (busy || Date.now() - loadedAt < FRESH) return;
    busy = true;
    try {
      show(await getTotals());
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
})();

// Say so at the top once entries have closed.
if (Date.now() >= Date.parse("2027-01-01T00:00:00-06:00")) document.getElementById("closed").hidden = false;
