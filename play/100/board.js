// The ten fastest whole-game times: each player's best on every main level, added up from the game's own leaderboards.
// index.levels.json comes with each version of the game, so this always asks for the levels as they are now.
(() => {
  const MAKER = 'SPANKYMCCRACKEN';
  const GOAL = 39087; // 10:51.45, the frozen time to beat in the rules, in sixtieths of a second.
  const AT_ONCE = 6;
  const FRESH = 120000;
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
    if (maker) add('maker', '★', 'SpankyMcCracken', 'Made the game. This is the time right now.', clock(maker.ticks));
    const goal = () => add('goal', '$100', 'Time to beat', 'Frozen for the whole contest', clock(GOAL));
    let isGoalShown = false;
    whole.forEach((p, i) => {
      if (!isGoalShown && p.ticks >= GOAL) {
        goal();
        isGoalShown = true;
      }
      add('', String(i + 1), p.name, '', clock(p.ticks));
    });
    if (!isGoalShown) goal();
    if (!whole.length) add('part', '1', 'Nobody yet', `Finish all ${all} levels to take first place`, '–');
    for (const p of partial) add('part', '', p.name, 'On the way', `${p.count} of ${all} levels`);
    note.textContent = "Live from the game's leaderboards. Best times on every main level, added up.";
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
