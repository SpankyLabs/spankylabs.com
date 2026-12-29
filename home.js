// spankylabs.com front page · AGPL-3.0
'use strict';
// The ideas used to live here. Old links, and Google's sign-in (which always comes back to this page), go on to /ideas/.
if (/[?&](code|error)=/.test(location.search) || /^#(ideas?|post|how|me|error|access_token)\b/.test(location.hash)) {
  document.documentElement.style.visibility = 'hidden';
  location.replace('/ideas/' + location.search + location.hash);
}
addEventListener('DOMContentLoaded', () => {
  for (const e of document.querySelectorAll('[data-until]')) if (Date.now() >= Date.parse(e.dataset.until)) e.remove();
  if (document.documentElement.style.visibility === 'hidden') return;
  window.slTrack && window.slTrack('home');
  // Snow falls on the ice side of the picture and embers rise on the fire side.
  const c = document.getElementById('sky'), g = c.getContext('2d');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // The trailer plays silently over the picture. If it cannot play, the picture and its snow stay.
  const film = document.getElementById('film');
  film.muted = true;
  film.addEventListener('playing', () => film.parentElement.classList.add('on'), { once: true });
  new IntersectionObserver(([e]) => { if (e.isIntersecting) film.play().catch(() => {}); else film.pause(); }).observe(film);
  let w = 0, h = 0;
  const bits = Array.from({ length: 70 }, (_, i) => ({ ice: i % 2 === 0, x: Math.random(), y: Math.random(), s: 1 + Math.floor(Math.random() * 3), v: .04 + Math.random() * .09, p: Math.random() * 7 }));
  const size = () => { w = c.width = c.clientWidth / 2; h = c.height = c.clientHeight / 2; };
  new ResizeObserver(size).observe(c); size();
  let last = 0;
  const draw = t => {
    if (film.parentElement.classList.contains('on')) return;
    requestAnimationFrame(draw);
    const d = Math.min(.05, (t - last) / 1000);
    if (d < .016) return;
    last = t; g.clearRect(0, 0, w, h);
    for (const b of bits) {
      b.y += (b.ice ? b.v : -b.v * 1.5) * d * 2;
      if (b.y > 1 || b.y < 0) { b.y = b.ice ? 0 : 1; b.x = Math.random(); }
      const x = (b.ice ? 0 : .5) + b.x * .5 + Math.sin(t / 900 + b.p) * .012;
      g.globalAlpha = b.ice ? .85 : Math.min(1, b.y * 1.6);
      g.fillStyle = b.ice ? '#dff4ff' : b.s > 2 ? '#ffd27a' : '#ff8a3c';
      g.fillRect(Math.round(x * w), Math.round(b.y * h), b.s, b.s);
    }
  };
  requestAnimationFrame(draw);
});
