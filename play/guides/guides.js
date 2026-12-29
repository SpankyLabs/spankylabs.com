"use strict";
// The lessons. When a video is on YouTube, put its address in `yt`, and its card links there too.
const LESSONS = [
  { id: "02_skating", title: "Skating", line: "Jump, tap dash, land, jump again. The fastest way to cross flat ground.", yt: "" },
  { id: "01_the_buttons", title: "The buttons", line: "Everything Kelvin can do, one button at a time.", yt: "" },
  { id: "14_flow_state", title: "Flow State", line: "Hold X and let go: one shot goes through everything in line. Your fastest sprint, too.", yt: "" },
  { id: "15_ice_state", title: "Ice State", line: "Freeze enemies and waterfalls, then climb them. Skate across water.", yt: "" },
  { id: "16_fire_state", title: "Fire State", line: "Burn thorns, blast into the air, and hold dash to go straight through enemies.", yt: "" },
  { id: "03_skate_on_water", title: "Run on water", line: "Holding dash burns your ice until you sink. Skating uses none of it.", yt: "" },
  { id: "04_temperature", title: "Temperature", line: "Your health and your power are the same bar. Stay off both ends.", yt: "" },
  { id: "05_rebounding", title: "Rebounding", line: "Hold B near anything that glows, aim, and let go.", yt: "" },
  { id: "06_charged_shots", title: "Charged shots", line: "Tapping is free. A charged shot spends all your ice or fire.", yt: "" },
  { id: "07_ice_and_fire", title: "Ice and Fire", line: "Fire burns through walls and thorns. Ice runs on water and rides slides.", yt: "" },
  { id: "08_slide_jump", title: "The slide jump", line: "Jump right at the end of the ice and fly.", yt: "" },
  { id: "09_wall_jumps", title: "Wall jumps", line: "Jump at the wall, then jump again. One wall is enough.", yt: "" },
  { id: "10_cracks", title: "Cracks", line: "One plain hit cracks you, the next one ends the run. Change state to seal them.", yt: "" },
  { id: "11_hot_and_cold", title: "Hot and cold rooms", line: "Some rooms push your temperature. Keep moving, or you explode or freeze.", yt: "" },
  { id: "12_portals", title: "Portals", line: "You keep your speed on the way through, so fall in fast.", yt: "" },
  { id: "13_hitboxes", title: "What hits you", line: "See what the game really checks. Turn it on in Settings.", yt: "" },
];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

function make(tag, props, ...inside) {
  const it = Object.assign(document.createElement(tag), props);
  it.append(...inside);
  return it;
}

// A silent loop until it is pressed. Then the whole lesson plays, with sound.
function clip(lesson) {
  const film = make("video", { muted: true, loop: true, playsInline: true, preload: "none", poster: `/play/guides/${lesson.id}.jpg`, src: `/play/guides/${lesson.id}_loop.mp4` });
  const box = make("button", { type: "button", className: "clip" }, film, make("span", { className: "tag" }, "▶ Watch with sound"));
  box.setAttribute("aria-label", `Watch ${lesson.title}`);
  box.addEventListener("click", () => {
    if (box.classList.contains("on")) { film.paused ? film.play() : film.pause(); return; }
    document.querySelectorAll(".clip.on").forEach(other => other.dispatchEvent(new Event("rest")));
    box.classList.add("on");
    Object.assign(film, { src: `/play/guides/${lesson.id}.mp4`, muted: false, loop: false });
    film.play();
  });
  const rest = () => {
    box.classList.remove("on");
    Object.assign(film, { src: `/play/guides/${lesson.id}_loop.mp4`, muted: true, loop: true });
    if (!calm) film.play().catch(() => {});
  };
  box.addEventListener("rest", rest);
  film.addEventListener("ended", rest);
  watcher.observe(film);
  return box;
}

const watcher = new IntersectionObserver(seen => seen.forEach(({ target, isIntersecting }) => {
  if (!isIntersecting) target.pause();
  else if (!calm && target.muted) target.play().catch(() => {});
}), { threshold: 0.35 });

function link(lesson) {
  return lesson.yt ? [make("a", { href: lesson.yt, target: "_blank", rel: "noopener" }, "Watch on YouTube")] : [];
}

const [first, ...others] = LESSONS;
const row = (name, secs, best) => make("div", { className: best ? "best" : "" }, name, make("i", { style: `width:${secs / 7.73 * 100}%` }), `${secs.toFixed(2)} s`);
document.getElementById("lead").append(clip(first), make("div", {},
  make("h2", {}, "Start with skating"),
  make("p", {}, first.line + " This is the move the whole game is built around."),
  make("div", { className: "race" }, row("Run", 7.73), row("Hold dash", 4.95), row("Skate", 3.77, true)),
  make("p", {}, "The same stretch of flat ground, measured in the game."), ...link(first)));
document.getElementById("grid").append(...others.map(lesson => make("article", { className: "card" }, clip(lesson), make("h3", {}, lesson.title), make("p", {}, lesson.line), ...link(lesson))));
