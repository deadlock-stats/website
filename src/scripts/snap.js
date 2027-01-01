// The start page settles on a section once this many pixels of the next one show. CSS cannot set that
// point: the browser picks its own. Without this file the CSS snapping in global.css stays in charge.
// One notch of a mouse wheel is about 100 pixels: a single one, by accident, does not snap.
const SHOWING = 150;
// How long the page has to be still before it settles, in milliseconds. In a long scroll the wheel stops
// briefly between two turns. When the page settled in such a stop, it next waits for as long as that stop
// took and a little more, up to the longest pause.
const PAUSE = 80;
const MARGIN = 100;
const LONGEST_PAUSE = 500;
const screens = matchMedia("(min-width: 900px) and (min-height: 640px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const sections = [...document.querySelectorAll(".hero, .privacy, .demo, .features, .rest, .fair, .download, .faq")];
let last = scrollY;
let down = true;
let timer;
// While the page settles: where it goes, and how far the wheel was turned meanwhile.
let target = null;
let turned = 0;
let pause = PAUSE;
// When the page last moved under the wheel, and how long it was still before the wheel turned again.
let moved = 0;
let still = 0;
// The section a dot or the way back to the top was clicked for. Until the page is there, no section on
// the way holds it: a long scroll can stall for longer than the pause. The wheel, a key or a press ends that.
let heading = null;

function settle() {
  target = null;
  pause = PAUSE;
  if (heading && scrollY > 0 && Math.abs(heading.getBoundingClientRect().top) > 1) return;
  heading = null;
  if (!screens.matches) return;
  const view = innerHeight;
  for (const [i, section] of sections.entries()) {
    const { top, bottom, height } = section.getBoundingClientRect();
    // Going down, the next section comes in from below. Going up, the one before comes in from above.
    const due = down ? top > 1 && top <= view - SHOWING : bottom >= SHOWING && bottom < view - 1;
    if (!due) continue;
    // The first screen starts at the very top of the page, the header included.
    const to = i === 0 ? 0 : scrollY + (down || height <= view ? top : bottom - view);
    // The last section can start lower than the page scrolls.
    if (Math.abs(Math.min(to, document.documentElement.scrollHeight - view) - scrollY) < 1) return;
    target = to;
    turned = 0;
    scrollTo({ top: to, behavior: calm.matches ? "instant" : "smooth" });
    return;
  }
}

// The way back to the top is there from the second screen on, but never on top of the demo.
const toTop = document.querySelector(".to-top");
const demo = document.querySelector(".demo iframe");
function offerTop() {
  const a = toTop.getBoundingClientRect();
  const b = demo?.getBoundingClientRect();
  const onDemo = b && a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
  toTop.classList.toggle("on", scrollY > innerHeight * 1.5 && !onDemo);
}
offerTop();
addEventListener("resize", offerTop);
toTop.addEventListener("click", () => (heading = sections[0]));

// One dot per section, in the same order. The section in the middle of the screen has the lit one.
const dots = [...document.querySelectorAll(".dots a")];
function light() {
  const now = sections.findLastIndex((section) => section.getBoundingClientRect().top <= innerHeight / 2);
  for (const [i, dot] of dots.entries()) dot.ariaCurrent = i === now ? "true" : null;
}
light();
addEventListener("resize", light);
for (const type of ["keydown", "pointerdown"]) addEventListener(type, () => (heading = null));
for (const [i, dot] of dots.entries()) {
  dot.addEventListener("click", () => {
    heading = sections[i];
    target = null;
  });
}

// This takes over from the CSS snapping.
const takeOver = () => (document.documentElement.style.scrollSnapType = screens.matches ? "none" : "");
takeOver();
screens.addEventListener("change", takeOver);

// Once the scrolling has come to rest. The last movement counts: who scrolls far and then a little back
// wants to go back.
addEventListener("scroll", () => {
  if (scrollY !== last) down = scrollY > last;
  last = scrollY;
  offerTop();
  light();
  if (target === null) moved = performance.now();
  clearTimeout(timer);
  timer = setTimeout(settle, pause);
}, { passive: true });

// The browser ignores the wheel while the page settles. Whoever keeps turning it wants to go on, so that
// ends the settling. One more notch in the same direction does not.
addEventListener("wheel", (event) => {
  heading = null;
  if (target === null) return;
  if (turned === 0) still = performance.now() - moved;
  turned += event.deltaY;
  if (turned * (target - scrollY) >= 0 && Math.abs(turned) < SHOWING) return;
  target = null;
  pause = Math.min(still + MARGIN, LONGEST_PAUSE);
  scrollTo({ top: scrollY, behavior: "instant" });
}, { passive: true });
