const still = matchMedia('(prefers-reduced-motion: reduce)');
const mouse = matchMedia('(hover: hover) and (pointer: fine)');

type Slot = { el: HTMLElement | null; vars: string[] };
const tilt: Slot = { el: null, vars: ['--rx', '--ry', '--gx', '--gy', '--glare'] };
const parallax: Slot = { el: null, vars: ['--px', '--py'] };

let last: PointerEvent | null = null;
let frame = 0;

function clear(slot: Slot) {
  for (const v of slot.vars) slot.el?.style.removeProperty(v);
  slot.el = null;
}

function track(slot: Slot, el: HTMLElement | null) {
  if (slot.el !== el) clear(slot);
  slot.el = el;
  if (!el || !last) return null;
  const r = el.getBoundingClientRect();
  return { x: (last.clientX - r.left) / r.width - 0.5, y: (last.clientY - r.top) / r.height - 0.5, w: r.width, h: r.height };
}

function step() {
  frame = 0;
  const target = last?.target instanceof Element ? last.target : null;

  const t = track(tilt, target?.closest<HTMLElement>('[data-tilt]') ?? null);
  if (t) {
    const s = tilt.el!.style;
    s.setProperty('--rx', `${(-t.y * 8).toFixed(2)}deg`);
    s.setProperty('--ry', `${(t.x * 10).toFixed(2)}deg`);
    s.setProperty('--gx', `${Math.round((t.x + 0.5) * 100)}%`);
    s.setProperty('--gy', `${Math.round((t.y + 0.5) * 100)}%`);
    s.setProperty('--glare', '1');
  }

  const p = track(parallax, target?.closest<HTMLElement>('[data-parallax]') ?? null);
  if (p) {
    parallax.el!.style.setProperty('--px', `${Math.round(-p.x * 26)}px`);
    parallax.el!.style.setProperty('--py', `${Math.round(-p.y * 16)}px`);
  }
}

function reset() {
  last = null;
  [tilt, parallax].forEach(clear);
}

document.addEventListener(
  'pointermove',
  (e) => {
    if (still.matches || !mouse.matches) return;
    last = e;
    frame ||= requestAnimationFrame(step);
  },
  { passive: true }
);
document.documentElement.addEventListener('pointerleave', reset);
still.addEventListener('change', reset);
