const $ = (id: string) => document.getElementById(id)!;
const pages = [...document.querySelectorAll<HTMLElement>('.page')];
const links = [...document.querySelectorAll<HTMLAnchorElement>('.rail a')];
const qs = [...document.querySelectorAll<HTMLDetailsElement>('.q')];
const topics = [...document.querySelectorAll<HTMLButtonElement>('[data-topic]')];
const search = $('q') as HTMLInputElement;

function show() {
  const q = search.value.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const hash = location.hash.slice(1);
  const key = pages.some((p) => p.dataset.key === hash) ? hash : pages[0].dataset.key!;
  for (const t of topics) t.setAttribute('aria-pressed', String(t.dataset.topic === q));
  for (const a of links) a.setAttribute('aria-current', String(!q && a.dataset.key === key));
  if (!words.length) {
    for (const d of qs) d.hidden = false;
    for (const p of pages) p.hidden = p.dataset.key !== key;
    $('none').hidden = true;
    return;
  }
  let hits = 0;
  for (const d of qs) {
    const hit = words.every((w) => d.dataset.find!.includes(w));
    d.hidden = !hit;
    d.open = hit;
    if (hit) hits++;
  }
  for (const p of pages) p.hidden = !p.querySelector('.q:not([hidden])');
  $('none').hidden = hits > 0;
}

search.addEventListener('input', show);
for (const t of topics) t.addEventListener('click', () => {
  search.value = search.value.trim().toLowerCase() === t.dataset.topic ? '' : t.dataset.topic!;
  show();
});
addEventListener('hashchange', () => { search.value = ''; show(); });
show();
