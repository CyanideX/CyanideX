// A visit is anything after 6 hours away, so clicking between pages doesn't wipe the badges
const GAP = 6 * 3600e3;
const now = Date.now();
let since = 0;
try {
  const last = Number(localStorage.getItem('cx-last') ?? 0);
  since = Number(localStorage.getItem('cx-since') ?? 0);
  if (now - last > GAP) {
    since = last;
    localStorage.setItem('cx-since', String(since));
  }
  localStorage.setItem('cx-last', String(now));
} catch {}

export const isNew = (iso: string) => since > 0 && Date.parse(iso) > since;

for (const el of document.querySelectorAll<HTMLElement>('[data-up]')) if (isNew(el.dataset.up!)) el.dataset.new = '';
