import { h } from './dom';
import { stack, toggle } from './mystack';

type Detail = {
  name: string; sub: string; version: string; dl: string; en: string; summary: string;
  own: string[]; ext: string[]; usedBy: string[]; state: string; flavor: string; note: string; url: string; help: boolean;
};

const PAGE = 12;
const MORE = 24;
const data: Record<string, Detail> = JSON.parse(document.getElementById('mod-data')!.textContent!);
const grid = document.getElementById('grid')!;
const cards = [...grid.querySelectorAll<HTMLButtonElement>('.mod')];
const detail = document.getElementById('detail')!;
const search = document.getElementById('q') as HTMLInputElement;
const scanBtn = document.getElementById('scan')!;
const mineBtn = document.getElementById('mine')!;
const stackBtn = document.getElementById('stackbtn')!;
const moreBtn = document.getElementById('more')!;
const phone = matchMedia('(max-width: 760px)');

const params = new URLSearchParams(location.search);
const view = {
  q: params.get('q') ?? '',
  status: params.get('status') ?? 'all',
  type: params.get('type') ?? 'all',
  sort: params.get('sort') ?? 'popular',
  scan: params.has('scan'),
  mine: params.has('mine'),
  mod: params.get('mod'),
  limit: PAGE
};

const SORTS: Record<string, (a: HTMLElement, b: HTMLElement) => number> = {
  popular: (a, b) => +b.dataset.dl! - +a.dataset.dl!,
  updated: (a, b) => (a.dataset.up! < b.dataset.up! ? 1 : -1),
  az: (a, b) => a.querySelector('.mod__name')!.textContent!.localeCompare(b.querySelector('.mod__name')!.textContent!)
};

function syncUrl() {
  const p = new URLSearchParams();
  if (view.q) p.set('q', view.q);
  if (view.status !== 'all') p.set('status', view.status);
  if (view.type !== 'all') p.set('type', view.type);
  if (view.sort !== 'popular') p.set('sort', view.sort);
  if (view.scan) p.set('scan', '');
  if (view.mine) p.set('mine', '');
  if (view.mod) p.set('mod', view.mod);
  const qs = [...p].map(([k, v]) => (v ? `${k}=${encodeURIComponent(v)}` : k)).join('&');
  history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
}

function press(selector: string, attr: string, value: string) {
  for (const b of document.querySelectorAll<HTMLElement>(selector)) b.setAttribute('aria-pressed', String(b.dataset[attr] === value));
}

function render() {
  const q = view.q.trim().toLowerCase();
  const hits = cards
    .filter((c) => (view.status === 'all' || c.dataset.state === view.status) && (view.type === 'all' || c.dataset.cat === view.type) && (!q || c.dataset.find!.includes(q)) && (!view.mine || stack.has(c.dataset.id!)))
    .sort(SORTS[view.sort] ?? SORTS.popular);
  const shown = new Set(hits.slice(0, view.limit));
  const hit = new Set(hits);
  grid.append(...hits, ...cards.filter((c) => !hit.has(c)));
  for (const c of cards) c.hidden = !shown.has(c);

  moreBtn.hidden = hits.length <= view.limit;
  document.getElementById('more-n')!.textContent = String(hits.length - view.limit);
  document.getElementById('none')!.hidden = hits.length > 0;

  grid.classList.toggle('is-scan', view.scan);
  scanBtn.setAttribute('aria-pressed', String(view.scan));
  scanBtn.querySelector('span')!.textContent = view.scan ? 'SCANNING' : 'SCAN';
  document.getElementById('scanline')!.hidden = !view.scan;
  document.getElementById('scan-n')!.textContent = String(shown.size);
  document.getElementById('scan-bw')!.textContent = String(hits.filter((c) => c.dataset.state === 'needs').length);
  document.getElementById('scan-unk')!.textContent = String(hits.filter((c) => c.dataset.state === 'unknown').length);

  paintStack();
  press('.chip', 'status', view.status);
  press('.seg button', 'sort', view.sort);
  syncUrl();
}

function paintStack() {
  for (const c of cards) c.toggleAttribute('data-mine', stack.has(c.dataset.id!));
  mineBtn.setAttribute('aria-pressed', String(view.mine));
  document.getElementById('mine-n')!.textContent = String(cards.filter((c) => stack.has(c.dataset.id!)).length);
  const on = !!view.mod && stack.has(view.mod);
  stackBtn.setAttribute('aria-pressed', String(on));
  stackBtn.textContent = on ? 'In my stack' : 'Add to my stack';
}

function field(name: string) {
  return detail.querySelector<HTMLElement>(`[data-f="${name}"]`)!;
}

function tags(list: string[], cls: string) {
  return list.map((t) => h('span', cls ? { class: cls } : {}, t));
}

function open(id: string | null) {
  view.mod = id;
  for (const c of cards) c.setAttribute('aria-pressed', String(c.dataset.id === id));
  const d = id ? data[id] : null;
  detail.hidden = !d;
  syncUrl();
  if (!d || !id) return;
  detail.dataset.state = d.state;
  field('id').textContent = id;
  field('name').textContent = d.name;
  field('sub').textContent = d.sub;
  field('flavor').textContent = d.flavor;
  field('note').textContent = d.note;
  field('noteBox').hidden = !d.note;
  field('version').textContent = d.version;
  field('dl').textContent = d.dl;
  field('en').textContent = d.en;
  field('summary').textContent = d.summary;
  field('noReqs').hidden = d.own.length + d.ext.length > 0;
  field('reqs').replaceChildren(...tags(d.own, 'own'), ...tags(d.ext, ''));
  field('usedBox').hidden = !d.usedBy.length;
  field('usedBy').replaceChildren(...tags(d.usedBy, 'user'));
  (field('url') as HTMLAnchorElement).href = d.url;
  const help = field('help') as HTMLAnchorElement;
  help.hidden = !d.help;
  help.hash = id;
  paintStack();
  const shot = cards.find((c) => c.dataset.id === id)!.querySelector('.shot')!.cloneNode(true);
  field('shot').replaceChildren(shot);
}

search.value = view.q;
search.addEventListener('input', () => { view.q = search.value; view.limit = PAGE; render(); });
scanBtn.addEventListener('click', () => { view.scan = !view.scan; render(); });
mineBtn.addEventListener('click', () => { view.mine = !view.mine; view.limit = PAGE; render(); });
stackBtn.addEventListener('click', () => { if (view.mod) toggle(view.mod); });
addEventListener('cx-stack', render);
moreBtn.addEventListener('click', () => { view.limit += MORE; render(); });
document.querySelectorAll<HTMLElement>('.chip').forEach((b) => b.addEventListener('click', () => { view.status = b.dataset.status!; view.limit = PAGE; render(); }));
const typeSel = document.getElementById('type') as HTMLSelectElement;
typeSel.value = view.type;
typeSel.addEventListener('change', () => { view.type = typeSel.value; view.limit = PAGE; render(); });
document.querySelectorAll<HTMLElement>('.seg button').forEach((b) => b.addEventListener('click', () => { view.sort = b.dataset.sort!; render(); }));
grid.addEventListener('click', (e) => {
  const card = (e.target as Element).closest<HTMLElement>('.mod');
  if (card) open(card.dataset.id!);
});
document.getElementById('close')!.addEventListener('click', () => open(null));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !detail.hidden && phone.matches) open(null); });

render();
if (view.mod) open(view.mod);
