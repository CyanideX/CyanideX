import { stack } from './mystack';

const board = document.getElementById('board')!;
const groups = [...board.querySelectorAll<HTMLElement>('.group')];
const view = { layout: 'columns', only: 'all' };

// Private mode can throw on storage, the toggles still work for the visit
try {
  view.layout = localStorage.getItem('cx-patch-view') ?? view.layout;
  view.only = localStorage.getItem('cx-patch-only') ?? view.only;
} catch {}

function render() {
  board.dataset.view = view.layout;
  const mine = view.only === 'mine';
  for (const g of groups) {
    const rows = [...g.querySelectorAll<HTMLElement>('li[data-id]')];
    for (const r of rows) r.hidden = mine && !stack.has(r.dataset.id!);
    g.querySelector('.group__n')!.textContent = String(rows.filter((r) => !r.hidden).length);
  }
  document.getElementById('mine-empty')!.hidden = !mine || stack.size > 0;
  for (const b of document.querySelectorAll<HTMLElement>('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === view.layout));
  for (const b of document.querySelectorAll<HTMLElement>('[data-only]')) b.setAttribute('aria-pressed', String(b.dataset.only === view.only));
}

function set(key: 'layout' | 'only', value: string) {
  view[key] = value;
  try { localStorage.setItem(key === 'layout' ? 'cx-patch-view' : 'cx-patch-only', value); } catch {}
  render();
}

for (const b of document.querySelectorAll<HTMLElement>('[data-view]')) b.addEventListener('click', () => set('layout', b.dataset.view!));
for (const b of document.querySelectorAll<HTMLElement>('[data-only]')) b.addEventListener('click', () => set('only', b.dataset.only!));
render();
