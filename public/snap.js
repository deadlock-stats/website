// The start page settles on a section once 60% of the next one shows. CSS cannot set that point:
// the browser picks its own. Without this file the CSS snapping in global.css stays in charge.
const SHOWING = 0.6;
const screens = matchMedia("(min-width: 900px) and (min-height: 640px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const sections = [...document.querySelectorAll(".hero, .privacy, .demo, .features, .rest, .fair, .download, .faq")];
let rest = scrollY;
let timer;

function settle() {
  const down = scrollY > rest;
  const moved = scrollY !== rest;
  rest = scrollY;
  if (!screens.matches || !moved) return;
  const view = innerHeight;
  for (const [i, section] of sections.entries()) {
    const { top, bottom, height } = section.getBoundingClientRect();
    // Going down, the next section comes in from below. Going up, the one before comes in from above.
    const due = down ? top > 1 && top <= view * (1 - SHOWING) : bottom >= view * SHOWING && bottom < view - 1;
    if (!due) continue;
    // The first screen starts at the very top of the page, the header included.
    const to = i === 0 ? 0 : scrollY + (down || height <= view ? top : bottom - view);
    scrollTo({ top: to, behavior: calm.matches ? "instant" : "smooth" });
    return;
  }
}

// This takes over from the CSS snapping.
const takeOver = () => (document.documentElement.style.scrollSnapType = screens.matches ? "none" : "");
takeOver();
screens.addEventListener("change", takeOver);

// Once the scrolling has come to rest.
addEventListener("scroll", () => {
  clearTimeout(timer);
  timer = setTimeout(settle, 120);
}, { passive: true });
