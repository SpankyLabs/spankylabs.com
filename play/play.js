// spankylabs.com/play · AGPL-3.0
'use strict';
(async () => {
  const $ = id => document.getElementById(id);
  window.slTrack && window.slTrack('play');
  // The trailer plays silently until someone asks for the sound. Then it starts over.
  const film = $('film'), stage = $('stage'), sound = $('sound');
  film.muted = true;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) film.controls = true;
  else new IntersectionObserver(([e]) => { if (e.isIntersecting) film.play().catch(() => { film.controls = true; }); else if (film.muted) film.pause(); }).observe(film);
  const label = () => { sound.textContent = film.muted ? 'Trailer with sound' : 'Mute trailer'; };
  sound.addEventListener('click', () => {
    film.muted = !film.muted;
    if (!film.muted) { film.currentTime = 0; film.controls = true; film.play().catch(() => {}); }
  });
  film.addEventListener('volumechange', label);
  const stopTrailer = () => { film.pause(); film.removeAttribute('src'); film.load(); film.remove(); stage.classList.remove('trailer'); };
  let game = '';
  try {
    const cfg = await (await fetch('/config.json', { cache: 'no-store' })).json();
    // Same-site path only, like /play/game/index.html
    if (typeof cfg.game === 'string' && /^\/[a-zA-Z0-9_\/.-]+$/.test(cfg.game) && !cfg.game.includes('..')) game = cfg.game;
  } catch {}
  if (!game) { stopTrailer(); $('start').hidden = true; $('soon').hidden = false; return; }
  // A shared level opens by itself: /play/?level=K7M4XQP2D
  const code = (new URLSearchParams(location.search).get('level') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[2-9A-HJKLMNP-Z]{9}$/.test(code)) {
    game += '?level=' + code;
    $('go').textContent = '▶ Play this level';
  }
  if (new URLSearchParams(location.search).get('signed') === 'in') $('go').textContent = '▶ Keep playing';
  // The game keeps its big file in this browser (tools/host_files.py in the game's code), so say so.
  try {
    if (await caches.has('bipolar-game') && (await (await caches.open('bipolar-game')).keys()).length) $('size').firstChild.textContent = 'Already downloaded. Only updates download again. ';
  } catch {}
  let frame = null;
  // On phones and tablets the game gets the whole screen, on its own page. In the box it would be tiny or cut off.
  const touch = matchMedia('(pointer: coarse)').matches;
  const page = document.documentElement;
  // iPhones do not let a page hide the browser's bars, but a game on the home screen opens without them.
  if (touch) $('tip').textContent = page.requestFullscreen || page.webkitRequestFullscreen ? 'Hold your phone sideways to play.'
    : 'Hold your phone sideways to play. For full screen on iPhone: start the game, tap Share, then Add to Home Screen, and open it from there.';
  $('go').addEventListener('click', () => {
    if (touch) {
      window.slTrack && window.slTrack('game_start');
      location.href = game;
      return;
    }
    frame = document.createElement('iframe');
    frame.src = game;
    frame.title = 'Bipolar';
    frame.allow = 'fullscreen; autoplay; gamepad';
    stopTrailer();
    $('start').remove();
    stage.append(frame);
    $('bar').hidden = false;
    frame.focus();
    window.slTrack && window.slTrack('game_start');
  });
  // The $500 page's Play button comes straight in.
  if (location.hash === '#now') {
    history.replaceState(null, '', location.pathname + location.search);
    $('go').click();
  }
  $('fs').addEventListener('click', () => {
    const el = $('stage');
    (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
    frame && frame.focus();
  });
})();

// The $500 Challenge has an end date: take its notice down once it is over.
for (const e of document.querySelectorAll("[data-until]")) if (Date.now() >= Date.parse(e.dataset.until)) e.remove();
