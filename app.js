// spankylabs.com · AGPL-3.0 · see LICENSE and BRAND.md
'use strict';
(() => {
  // Never run inside someone else's frame (clickjacking).
  if (window.top !== window.self) { window.top.location = window.self.location.href; return; }

  // Someone signing in from inside the game goes back to it once Google is done. See play/account.js.
  let wayBack = '';
  try {
    const w = JSON.parse(localStorage.getItem('bipolar-signin') || 'null');
    if (w && Date.now() - w.at < 15 * 60e3 && ['/play/', '/play/game/index.html'].includes(w.to) && /[?&](code|error)=/.test(location.search)) wayBack = w.to;
    else if (w) localStorage.removeItem('bipolar-signin');
  } catch {}
  if (wayBack) document.body.style.visibility = 'hidden';
  const goBack = isIn => { if (!isIn) localStorage.removeItem('bipolar-signin'); location.replace(wayBack + (isIn ? '?signed=in' : '')); };

  // Two pages share this file: /ideas/ (what it is, the top ideas, posting) and /ideas/browse/ (every idea, and each one's own page).
  const browsing = !!document.querySelector('main[data-page=browse]');
  if (!browsing && !wayBack && /^#idea=/.test(location.hash)) { location.replace('/ideas/browse/' + location.hash); return; }

  // Circuit-board traces around the page, like the video.
  const svg = document.getElementById('circuit');
  function drawCircuit() {
    const w = innerWidth, h = innerHeight;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
    let out = '';
    const n = Math.round(w * h / 9000);
    for (let i = 0; i < n; i++) {
      let x = Math.round(rnd() * w / 30) * 30, y = Math.round(rnd() * h / 30) * 30;
      let d = `M${x} ${y}`;
      const k = 2 + Math.floor(rnd() * 4);
      for (let j = 0; j < k; j++) { const [dx, dy] = dirs[Math.floor(rnd() * 8)]; const l = 40 + Math.floor(rnd() * 9) * 20; x += dx * l; y += dy * l; d += ` L${x} ${y}`; }
      const wdt = [1.5, 1.5, 2, 3][Math.floor(rnd() * 4)];
      out += `<path d="${d}" fill="none" stroke="#5c5c5c" stroke-width="${wdt}" stroke-linejoin="round"/>`;
      out += rnd() < .5 ? `<circle cx="${x}" cy="${y}" r="5" fill="none" stroke="#7a7a7a" stroke-width="2"/>` : `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="#7a7a7a"/>`;
    }
    svg.innerHTML = out;
  }
  drawCircuit();
  new ResizeObserver(drawCircuit).observe(document.documentElement);

  const Y = 2026;   // the one and only round. It started in 2026, so its rows keep that year
  // Parts that are only on the other page become loose elements nobody sees.
  const loose = {};
  const $ = id => document.getElementById(id) || (loose[id] ||= document.createElement('label').appendChild(document.createElement('form')));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Only real https links, never javascript:, data: or look-alike tricks.
  const safe = u => { try { const x = new URL(u || ''); return x.protocol === 'https:' && !x.username && !x.password ? x.href : ''; } catch { return ''; } };
  const DUE = Date.parse('2027-02-01T00:00:00-06:00');   // the end of January 31, US Central. The database keeps the same dates (019_january_window.sql)
  const VOTES_END = Date.parse('2028-01-01T00:00:00-06:00');
  const open = () => Date.now() < DUE;
  let taking = true;   // false while the database is not taking posts
  const REASONS = [['scam', 'Scam or fake project'], ['hate', 'Hate or harassment'], ['illegal', 'Illegal or harmful'], ['sexual', 'Sexual content'], ['private-info', "Someone's private info"], ['malware', 'Malware or phishing link'], ['spam', 'Spam'], ['other', 'Something else']];
  let sb = null, me = null, list = [], mine = [], follows = new Set(), myVotes = [], upped = new Set(), myPost = null, onlyFollow = false;
  const ext = 'target="_blank" rel="noopener noreferrer nofollow ugc"';
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

  function tick() {
    const ms = Math.max(0, DUE - Date.now());
    $('cd-d').textContent = Math.floor(ms / 864e5); $('cd-h').textContent = Math.floor(ms / 36e5) % 24; $('cd-m').textContent = Math.floor(ms / 6e4) % 60;
    if (!open()) {
      $('clock').hidden = true;
      $('due').textContent = "Posting closed for good on January 31, 2027." + (Date.now() < VOTES_END ? ' Voting runs through December 31, 2027.' : " Voting closed on December 31, 2027. Humanity's Best Ideas is now a permanent record.");
      $('sparks').hidden = true;
      for (const f of ['form', 'signin']) for (const el of $(f).elements) el.disabled = true;
      $('f-status').textContent = 'Posting closed for good at the end of January 31, 2027.';
    } else if (!taking) {
      for (const el of $('form').elements) el.disabled = true;
      $('f-status').textContent = $('s-status').textContent = 'Posting opens again very soon. Check back a little later.';
    }
  }

  // ---- Finding ideas ----
  // Topics come from the words in a post, so nobody has to file their idea.
  const TOPICS = [
    ['Food', /\b(food|hunger|hungry|meals?|lunch|dinner|farm\w*|garden\w*|grocer\w*|cook\w*)\b/i],
    ['Health', /\b(health\w*|doctors?|hospitals?|medic\w*|mental|cures?|disease\w*|vaccin\w*|therap\w*|disab\w*|cancer|sick|addict\w*|sleep)\b/i],
    ['Energy', /\b(energy|fusion|solar|batter(?:y|ies)|nuclear|power grid|electricity)\b/i],
    ['Science', /\b(science|scien\w*|research\w*|labs?|materials?|physics|biolog\w*|protein\w*|space|discover\w*)\b/i],
    ['Learning', /\b(school\w*|teach\w*|student\w*|learn\w*|tutor\w*|educat\w*|classrooms?|read(?:ing|ers?)|literacy)\b/i],
    ['Community', /\b(neighbou?r\w*|communit\w*|lonel\w*|volunteer\w*|friends?|elder\w*|grand(?:ma|pa|parents?)|famil\w*|us vs them)\b/i],
    ['Planet', /\b(climate|plastic|ocean\w*|recycl\w*|pollut\w*|trees?|forests?|wildlife|water)\b/i],
    ['Home & money', /\b(hous(?:e|es|ing)|homeless\w*|rent\w*|money|wealth\w*|debts?|jobs?|poverty|poor|tax\w*|income|budget\w*)\b/i],
    ['Getting around', /\b(bus(?:es)?|trains?|transit|rides?|cars?|bikes?|roads?|commut\w*)\b/i],
    ['Tools & tech', /\b(apps?|software|websites?|robots?|code|open data|3d print\w*)\b/i],
  ];
  const topicsOf = p => p.topics ||= TOPICS.filter(([, re]) => re.test([p.title, p.what, p.helps].join(' '))).map(t => t[0]);
  const SORTS = {
    votes: () => 0,   // the list arrives in this order
    new: (a, b) => b.created_at.localeCompare(a.created_at),
    talk: (a, b) => (b.ideas || 0) - (a.ideas || 0),
    backers: (a, b) => (b.backers || 0) - (a.backers || 0),
    quiet: (a, b) => (a.ideas || 0) - (b.ideas || 0) || b.created_at.localeCompare(a.created_at),
    random: (a, b) => a.dice - b.dice,
  };
  const PAGE = 24;
  const ask = new URLSearchParams(browsing ? location.search : '');
  let sort = Object.hasOwn(SORTS, ask.get('sort') || '') ? ask.get('sort') : 'votes', topic = ask.get('topic') || '', many = PAGE;
  $('q').value = ask.get('q') || '';

  function shown() {
    const q = ($('q').value || '').trim().toLowerCase();
    return list.filter(p => (!q || [p.title, p.what, p.helps, p.name].join(' ').toLowerCase().includes(q))
      && (!topic || topicsOf(p).includes(topic)) && (!onlyFollow || follows.has(p.user_id))).sort(SORTS[sort]);
  }

  const ideaUrl = u => `/ideas/browse/${browsing ? location.search : ''}#idea=${u}`;
  function card(p) {
    const n = p.place, f = follows.has(p.user_id), self = me && p.user_id === me.id;
    return `<article class="idea frame" data-u="${esc(p.user_id)}"><span class="num${n <= 3 && p.votes ? ' top3' : ''}">${p.votes ? '#' + n : 'New'}</span>
      <h3><a href="${esc(ideaUrl(p.user_id))}">${esc(p.title)}</a></h3><p class="by">by ${esc(p.name)}</p>
      <p class="what">${esc(p.what)}</p><p class="helps">Helps: ${esc(p.helps)}</p>
      <div class="foot"><span>${plural(p.votes || 0, 'vote', 'votes')}</span><span>${plural(p.ideas || 0, 'comment', 'comments')}</span>${self ? '<span class="follow">Yours</span>' : `<button class="follow" type="button" aria-pressed="${f}">${f ? '★ Following' : '☆ Follow'}</button>`}</div></article>`;
  }

  function render() {
    const say = (b, t) => { $('list').innerHTML = `<div class="frame empty"><b>${b}</b>${t}</div>`; $('more').hidden = true; $('found').textContent = ''; };
    if (!sb) return say('The ideas are offline', 'Try again in a minute.');
    if (!list.length) return say('No ideas yet', open() ? 'Be the first. <a href="/ideas/#post">Post your idea</a>.' : 'Nobody posted one.');
    if (!browsing) {
      $('list').innerHTML = list.slice(0, 3).map(card).join('');
      $('top-title').textContent = list[0].votes ? 'Top ideas' : 'The ideas';
      $('all').hidden = false; $('all').firstElementChild.textContent = list.length > 3 ? `Browse all ${list.length} ideas` : 'Browse the ideas';
      return;
    }
    for (const b of document.querySelectorAll('[data-sort]')) b.setAttribute('aria-pressed', b.dataset.sort === sort);
    const used = TOPICS.map(([t]) => [t, list.filter(p => topicsOf(p).includes(t)).length]).filter(t => t[1]);
    $('topics').hidden = !used.length;
    $('topics').innerHTML = '<span class="name">Topic</span>' + [['', list.length], ...used].map(([t, n]) => `<button class="pill topic" type="button" data-topic="${esc(t)}" aria-pressed="${t === topic}">${esc(t || 'All')} ${n}</button>`).join('');
    const out = shown();
    if (!out.length) return say('Nothing matches', onlyFollow ? 'Follow an idea and it shows up here.' : '<button class="pill" type="button" id="clear">Clear the search</button>');
    $('found').textContent = out.length === list.length ? plural(list.length, 'idea', 'ideas') : `${out.length} of ${plural(list.length, 'idea', 'ideas')}`;
    $('list').innerHTML = out.slice(0, many).map(card).join('');
    $('more').hidden = out.length <= many;
  }

  // What you picked stays in the address, so Back works and a view can be shared.
  function pick() {
    many = PAGE;
    const u = new URLSearchParams();
    if ($('q').value.trim()) u.set('q', $('q').value.trim());
    if (sort !== 'votes') u.set('sort', sort);
    if (topic) u.set('topic', topic);
    history.replaceState(null, '', location.pathname + (String(u) && '?' + u) + location.hash);
    render();
  }
  $('q').addEventListener('input', pick);
  $('sorts').addEventListener('click', e => {
    const b = e.target.closest('[data-sort]'); if (!b) return;
    sort = b.dataset.sort; if (sort === 'random') for (const p of list) p.dice = Math.random();
    pick();
  });
  $('topics').addEventListener('click', e => { const b = e.target.closest('[data-topic]'); if (b) { topic = b.dataset.topic; pick(); } });
  $('more').addEventListener('click', () => { many += PAGE; render(); });
  $('list').addEventListener('click', e => { if (e.target.id === 'clear') { $('q').value = ''; topic = ''; pick(); } });
  $('only-follow').addEventListener('click', () => { onlyFollow = !onlyFollow; $('only-follow').setAttribute('aria-pressed', onlyFollow); many = PAGE; render(); });

  // Follow / unfollow, from a card or an idea page.
  async function toggleFollow(u) {
    if (!me) { google(null); return; }
    const was = follows.has(u);
    was ? follows.delete(u) : follows.add(u);
    const r = was ? await sb.from('follows').delete().eq('post_user', u).eq('year', Y) : await sb.from('follows').insert({ post_user: u, year: Y });
    if (r.error) { was ? follows.add(u) : follows.delete(u); }
    render(); account(); if (openId === u) detail(u);
  }

  // ---- One idea and its comments (the table is called improvements) ----
  let openId = null, imps = [], saySort = 'top';
  async function detail(u) {
    const p = list.find(x => x.user_id === u);
    if (!p) { $('detail').innerHTML = '<a class="crumb" href="#ideas">← All ideas</a><div class="frame empty"><b>That idea is not here</b>It may have been removed.</div>'; return; }
    const r = await sb.from('improvements_ranked').select('*').eq('post_user', u).eq('year', Y).order('upvotes', { ascending: false }).order('created_at').limit(200);
    if (openId !== u) return;
    imps = r.data || [];
    if (saySort === 'new') imps.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const line = shown(), at = line.indexOf(p), prev = line[at - 1], next = line[at + 1];
    const self = me && me.id === u, f = follows.has(u), link = safe(p.link), src = safe(p.source);
    const md = me?.user_metadata || {};
    $('detail').innerHTML = `<div class="walk"><a href="#ideas">← All ideas</a><span>${prev ? `<a href="#idea=${esc(prev.user_id)}">Previous</a>` : ''}${prev && next ? ' &nbsp; ' : ''}${next ? `<a href="#idea=${esc(next.user_id)}">Next idea →</a>` : ''}</span></div>
      <article class="frame" data-u="${esc(u)}"><h2 style="margin-bottom:4px">${esc(p.title)}</h2><p class="by" style="color:var(--dim)">by ${esc(p.name)} ${p.votes ? `· #${p.place} of ${list.length}` : ''}</p>
        <p class="plan">${esc(p.what)}</p><p class="helps" style="font-weight:700">Helps: ${esc(p.helps)}</p>
        <div class="links" style="display:flex;flex-wrap:wrap;gap:16px;font-weight:700">${src ? `<a href="${esc(src)}" ${ext}>Read the full plan</a>` : ''}${link ? `<a href="${esc(link)}" ${ext}>Try it</a>` : ''}</div>
        <div class="acts"><span class="count" style="text-align:left">${p.votes || 0}<small>${p.votes === 1 ? 'vote' : 'votes'} · ${p.backers || 0} backers</small></span>
          <button class="give cut" disabled>${self ? 'Your idea' : 'Vote soon'}</button>
          ${self ? '' : `<button class="chip cut d-follow" type="button" aria-pressed="${f}">${f ? '★ Following' : '☆ Follow'}</button>`}
          <button class="chip cut d-share" type="button">Copy link</button>${self ? '' : '<button class="report d-report" type="button">Report</button>'}<span class="status" id="d-status"></span></div><div class="rep" id="d-rep" hidden></div>
      </article>
      <div class="sayhead"><h2>${imps.length ? plural(imps.length, 'comment', 'comments') : 'Comments'}</h2>${imps.length > 1 ? ['top', 'new'].map(k => `<button class="pill say" type="button" data-say="${k}" aria-pressed="${saySort === k}">${k === 'top' ? 'Top' : 'Newest'}</button>`).join('') : ''}</div>
      <div class="imps" id="imps">${imps.length ? imps.map(i => {
        const mineI = me && i.user_id === me.id, on = upped.has(i.id);
        return `<div class="imp" data-i="${i.id}"><button class="up${on ? ' on' : ''}" type="button" ${mineI ? 'disabled title="Your comment"' : ''} aria-pressed="${on}" aria-label="Upvote"><span>▲</span><b>${i.upvotes}</b></button>
          <div><p>${esc(i.body)}</p><span class="by">${esc(i.name)} · ${new Date(i.created_at).toLocaleDateString()}</span>
          ${mineI ? ' · <button class="report i-del" type="button">Delete</button>' : ' · <button class="report i-rep" type="button">Report</button>'}<div class="rep" hidden></div></div></div>`;
      }).join('') : '<div class="frame empty"><b>No comments yet</b>What would make this idea better?</div>'}</div>
      ${me ? `<form class="add frame" id="add"><label for="a-body">Your comment<textarea id="a-body" maxlength="600" required placeholder="What do you think? What would make it better?"></textarea></label>
        <label for="a-name">Your name<input id="a-name" maxlength="60" required value="${esc((md.full_name || md.name || '').split(' ')[0])}"></label>
        <div class="row"><button class="give cut" type="submit">Post comment</button><span class="status" id="a-status"></span></div></form>`
        : '<p class="frame" style="margin-top:16px"><button class="give cut d-in" type="button">Sign in with Google to comment</button></p>'}`;
  }

  function route() {
    const m = location.hash.match(/^#idea=([0-9a-f-]{36})$/);
    openId = m ? m[1] : null;
    if (!browsing) return;
    $('detail').hidden = !openId; $('list').hidden = !!openId; $('tools').hidden = !!openId;
    if (openId) $('more').hidden = true; else render();
    if (openId && sb) { detail(openId); scrollTo(0, 0); }
  }
  addEventListener('hashchange', route);

  $('detail').addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.classList.contains('d-follow')) return toggleFollow(openId);
    if (t.classList.contains('d-share')) { await navigator.clipboard?.writeText(location.href); $('d-status').textContent = 'Link copied.'; return; }
    if (t.classList.contains('d-in')) return google(null);
    if (t.dataset.say) { saySort = t.dataset.say; return detail(openId); }
    if (t.classList.contains('d-report') || t.closest('#d-rep')) return reportIdea(t);
    const row = t.closest('.imp'); if (!row) return;
    const id = +row.dataset.i;
    if (t.classList.contains('up')) {
      if (!me) { google(null); return; }
      t.disabled = true;
      const r = upped.has(id) ? await sb.from('improvement_votes').delete().eq('improvement_id', id) : await sb.from('improvement_votes').insert({ improvement_id: id });
      if (!r.error) upped.has(id) ? upped.delete(id) : upped.add(id);
      return detail(openId);
    }
    if (t.classList.contains('i-del')) {
      if (!confirm('Delete your comment? This cannot be undone.')) return;
      await sb.from('improvements').delete().eq('id', id); await load(); return detail(openId);
    }
    const box = row.querySelector('.rep');
    if (t.classList.contains('i-rep')) {
      if (!me) { box.hidden = false; box.textContent = 'Sign in with Google (top right) to report.'; return; }
      box.hidden = false;
      box.innerHTML = `<select aria-label="Why are you reporting this?"><option value="">Why?</option>${REASONS.map(([v, x]) => `<option value="${v}">${esc(x)}</option>`).join('')}</select><button class="give cut i-send" type="button">Send report</button>`;
      return;
    }
    if (t.classList.contains('i-send')) {
      const reason = box.querySelector('select').value; if (!reason) return;
      const { error } = await sb.from('improvement_reports').insert({ improvement_id: id, reason });
      box.textContent = !error ? 'Thanks. Comments with several reports are hidden until reviewed.' : error.code === '23505' ? 'You already reported this. Thanks.' : 'That report did not send. Try again.';
    }
  });
  $('detail').addEventListener('submit', async e => {
    e.preventDefault(); if (!me || !openId) return;
    const body = $('a-body').value.trim(), name = $('a-name').value.trim();
    if (body.length < 3 || !name) return;
    if (/https?:\/\//i.test(name)) { $('a-status').textContent = 'No links in your name.'; return; }
    $('a-status').textContent = 'Posting…';
    const { error } = await sb.from('improvements').insert({ post_user: openId, year: Y, name, body });
    if (error) { $('a-status').textContent = /too many/.test(error.message || '') ? 'You have posted a lot of comments today. Try again tomorrow.' : 'That did not post. Try again.'; return; }
    await load(); detail(openId);
  });

  // ---- Your account: your idea, follows, votes, suggestions ----
  async function account() {
    $('me').hidden = !me; $('only-follow').hidden = !me;
    if (!me) return;
    $('me-email').textContent = me.email || '';
    const t = u => list.find(p => p.user_id === u);
    $('me-post').innerHTML = myPost ? `<p><a href="/ideas/browse/#idea=${esc(me.id)}"><b>${esc(myPost.title)}</b></a></p><p class="demo" style="margin:0">${t(me.id) ? `${t(me.id).votes} votes · ${plural(t(me.id).ideas || 0, 'comment', 'comments')}` : 'Hidden while reports are reviewed.'}</p>`
      : `<p>You haven't posted yet.</p><p><a href="/ideas/#post">Post your idea</a></p>`;
    const fl = [...follows].map(t).filter(Boolean);
    $('me-follows').innerHTML = fl.length ? fl.map(p => `<li><a href="/ideas/browse/#idea=${esc(p.user_id)}">${esc(p.title)}</a><br><span class="demo">${p.votes} votes · ${plural(p.ideas || 0, 'comment', 'comments')}</span></li>`).join('') : '<li>None yet. Tap ☆ Follow on any idea.</li>';
    const tot = {}; for (const v of myVotes) tot[v.post_user] = (tot[v.post_user] || 0) + v.dollars;
    const vk = Object.keys(tot);
    $('me-votes').innerHTML = vk.length ? `<ul>${vk.map(u => `<li><a href="/ideas/browse/#idea=${esc(u)}">${esc(t(u)?.title || 'An idea')}</a>: ${plural(tot[u], 'vote', 'votes')} ($${tot[u]})</li>`).join('')}</ul>` : '<p>No votes yet. Paid voting opens soon.</p>';
    const r = await sb.from('improvements_ranked').select('id,post_user,body,upvotes').eq('user_id', me.id).order('created_at', { ascending: false }).limit(100);
    const mi = r.data || [];
    $('me-imps').innerHTML = mi.length ? mi.map(i => `<li>${esc(i.body.slice(0, 120))}${i.body.length > 120 ? '…' : ''}<br><span class="demo">▲ ${i.upvotes} on <a href="/ideas/browse/#idea=${esc(i.post_user)}">${esc(t(i.post_user)?.title || 'an idea')}</a></span></li>`).join('') : '<li>None yet. Open any idea to comment on it.</li>';
  }

  $('list').addEventListener('click', e => { const b = e.target.closest('.follow'); if (b) toggleFollow(b.closest('.idea').dataset.u); });

  // Report an idea: sign in first, pick a reason, send once.
  async function reportIdea(btn) {
    const box = $('d-rep');
    if (!me) { google(null); return; }
    if (btn.classList.contains('rep-cancel')) { box.hidden = true; box.innerHTML = ''; return; }
    if (btn.classList.contains('d-report')) {
      box.hidden = false;
      box.innerHTML = `<select aria-label="Why are you reporting this?"><option value="">Why?</option>${REASONS.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select>
        <button class="give cut" type="button">Send report</button><button class="report rep-cancel" type="button">Cancel</button>`;
      return;
    }
    const reason = box.querySelector('select').value;
    if (!reason) { box.querySelector('select').focus(); return; }
    btn.disabled = true;
    const { error } = await sb.from('reports').insert({ post_user: openId, year: Y, reason });
    box.textContent = !error ? 'Thanks. We review every report, and posts with several reports are hidden until reviewed.'
      : error.code === '23505' ? 'You already reported this post. Thanks.'
      : /too many/.test(error.message || '') ? 'You have sent a lot of reports today. Try again tomorrow.'
      : 'That report did not send. Try again.';
  }

  async function load() {
    const { data, error } = await sb.from('harbor').select('*').eq('year', Y).order('votes', { ascending: false }).order('created_at').limit(1000);
    if (error) { $('list').innerHTML = '<div class="frame empty"><b>The ideas are slow to load</b>Refresh in a moment.</div>'; return; }
    list = data || [];
    list.forEach((p, i) => { p.place = i + 1; p.dice = Math.random(); });
    if (me) {
      const [v, f, u] = await Promise.all([
        sb.from('votes').select('post_user,dollars').eq('year', Y),
        sb.from('follows').select('post_user').eq('year', Y),
        sb.from('improvement_votes').select('improvement_id')]);
      myVotes = v.data || []; mine = myVotes.map(r => r.post_user);
      follows = new Set((f.data || []).map(r => r.post_user)); upped = new Set((u.data || []).map(r => r.improvement_id));
    } else { myVotes = []; mine = []; follows = new Set(); upped = new Set(); }
    render(); account(); route();
  }

  async function signedIn(user) {
    me = user;
    $('signin').hidden = !!user; $('form').hidden = !user;
    $('nav-in').hidden = !!user; $('nav-me').hidden = !user;
    if (!user) return;
    const back = sessionStorage.getItem('goBack'); sessionStorage.removeItem('goBack');
    if (!browsing && back?.startsWith('/ideas/browse/')) { location.replace(back); return; }
    const md = user.user_metadata || {};
    $('nav-name').textContent = (md.full_name || md.name || user.email || '').split(' ')[0] || 'Signed in';
    if (sessionStorage.getItem('goPost')) { sessionStorage.removeItem('goPost'); setTimeout(() => $('post').scrollIntoView({ behavior: 'smooth' }), 300); }
    $('who').textContent = user.email;
    const { data } = await sb.from('posts').select('*').eq('user_id', user.id).eq('year', Y).maybeSingle();
    myPost = data || null;
    if (data) launched(data);
  }

  function launched(p) {
    $('formTitle').textContent = 'Your idea is posted';
    for (const k of ['sparks', 'see', 'post-note']) $(k).hidden = true;
    for (const k of ['name', 'title', 'what', 'helps', 'source', 'link']) { $('f-' + k).value = p[k] || ''; $('f-' + k).readOnly = true; }
    $('f-final').closest('label').hidden = true; $('f-save').hidden = true;
    $('f-status').textContent = p.hidden ? 'Your post is hidden while we review reports about it.' : 'Posts are final. Yours is in the permanent record.';
  }

  async function google(statusEl) {
    if (!sb) return;
    if (statusEl) statusEl.textContent = 'Opening Google…';
    // Google comes back to the front page. From browsing, go back to the same idea; otherwise, on to the form.
    if (browsing) sessionStorage.setItem('goBack', location.pathname + location.search + location.hash);
    else sessionStorage.setItem('goPost', '1');
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/' } });
    if (error && statusEl) statusEl.textContent = 'Google sign-in did not start. Try again.';
  }
  $('signin').addEventListener('submit', e => { e.preventDefault(); google($('s-status')); });
  $('nav-in').addEventListener('click', () => google(null));
  $('nav-out').addEventListener('click', async e => { e.preventDefault(); await sb.auth.signOut(); location.href = '/ideas/'; });
  $('signout').addEventListener('click', async e => { e.preventDefault(); await sb.auth.signOut(); location.href = '/ideas/'; });

  $('form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!open()) { tick(); return; }
    if (!me) return;
    const v = id => $(id).value.trim();
    if (!safe(v('f-source'))) { $('f-status').textContent = 'The full plan link must be a real address starting with https://'; return; }
    if (v('f-link') && !safe(v('f-link'))) { $('f-status').textContent = 'Links must start with https://'; return; }
    if (/https?:\/\//i.test(v('f-name') + v('f-title') + v('f-helps'))) { $('f-status').textContent = 'Put links only in the link boxes.'; return; }
    if (!$('f-final').checked) { $('f-status').textContent = 'Tick the box to agree to the rules and confirm your post is final.'; return; }
    $('f-save').disabled = true; $('f-status').textContent = 'Posting…';
    const row = { user_id: me.id, year: Y, name: v('f-name'), title: v('f-title'), what: v('f-what'), helps: v('f-helps'), source: safe(v('f-source')), link: v('f-link') ? safe(v('f-link')) : '' };
    const { error } = await sb.from('posts').insert(row);
    if (error) { $('f-status').textContent = error.code === '23505' ? 'You already posted your idea.' : 'That did not save. Check the boxes and try again.'; $('f-save').disabled = false; return; }
    myPost = row; launched(row); load();
  });

  tick(); setInterval(tick, 30000);
  window.slTrack && window.slTrack('home');
  (async () => {
    try {
      const cfg = await (await fetch('/config.json', { cache: 'no-store' })).json();
      const fv = safe(cfg.fullVideo); if (fv) { $('full-video').href = fv; $('full-video').hidden = false; }
      sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } });
    } catch (e) { if (wayBack) goBack(false); render(); return; }
    const { data: { session } } = await sb.auth.getSession();
    if (wayBack) { goBack(!!session); return; }
    await signedIn(session?.user || null);
    sb.auth.onAuthStateChange((_ev, s) => { if ((s?.user?.id || null) !== (me?.id || null)) signedIn(s?.user || null).then(load); });
    load();
    const t = await sb.rpc('posting_open', { y: Y });
    if (!t.error && t.data === false) { taking = false; tick(); }
  })();
})();
