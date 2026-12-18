import { clashes, installOrder, type ConflictGroup, type Pick } from '../lib/status';
import { copyButton, h } from './dom';
import { saveStack, stack } from './mystack';
import { isNew } from './visit';

type Mod = { name: string; version: string; url: string; state: string; tag: string; own: string[]; ext: string[]; updated: string };
type Boot = {
  picks: Pick[]; groups: Record<string, ConflictGroup>; pairs: string[][]; exceptions: string[][];
  version: string; states: Record<string, { label: string }>;
  frameworks: Record<string, { version: string; fresh: boolean }>;
  mods: Record<string, Mod>;
};

const data: Boot = JSON.parse(document.getElementById('stack-data')!.textContent!);
const $ = (id: string) => document.getElementById(id)!;
const chips = [...document.querySelectorAll<HTMLButtonElement>('.chip')];
const nameOf = new Map(data.picks.map((p) => [p.key, p.name]));
const idByName = new Map(Object.entries(data.mods).map(([id, m]) => [m.name, id]));

// A shared link shows its list without touching the saved one until you take it
const shared = new URLSearchParams(location.search).get('s');
const picked = shared === null ? new Set(stack) : new Set(shared.split(',').filter((k) => nameOf.has(k)));
$('shared').hidden = shared === null;
let find = '';

// Saving fires cx-stack, which renders
function commit() {
  if (shared === null) saveStack(picked);
  else render();
}

function renderChips() {
  const q = find.trim().toLowerCase();
  let shown = 0;
  for (const c of chips) {
    const on = picked.has(c.dataset.key!);
    const hit = !q || c.dataset.find!.includes(q);
    c.setAttribute('aria-pressed', String(on));
    c.hidden = c.classList.contains('chip--more') ? !on && (!q || !hit || shown++ >= 40) : !hit;
  }
  $('more-hint').hidden = !!q;
  $('count').textContent = String(picked.size);
}

function renderClashes() {
  const found = clashes(picked, data.picks, data.groups, data.pairs, data.exceptions);
  const verdict = $('verdict');
  verdict.toggleAttribute('data-bad', found.length > 0);
  verdict.replaceChildren(
    ...(found.length ? [h('span', { class: 'fx-bw', 'aria-hidden': 'true', style: 'position: absolute; inset: 0' })] : []),
    h('b', {}, String(found.length || picked.size)),
    h('span', {},
      h('strong', {}, found.length ? `${found.length === 1 ? 'Conflict' : 'Conflicts'} in your stack` : 'All clear'),
      found.length ? 'Sort these before you load a save.' : 'Nothing here fights with anything else.')
  );
  $('clashes').replaceChildren(...found.map((c) => h('article', { class: 'clash' },
    h('p', { class: 'clash__head' }, c.label, h('span', {}, 'PICK ONE')),
    h('p', { class: 'tags' }, ...c.keys.map((k) => h('span', {}, nameOf.get(k) ?? k))),
    h('p', {}, c.why),
    ...(c.fix ? [h('p', {}, h('b', {}, 'TRY '), c.fix)] : [])
  )));
}

function renderMods(ids: string[]) {
  const list = ids.map((id) => ({ id, ...data.mods[id] }));
  const tally = new Map<string, number>();
  for (const m of list) tally.set(m.state, (tally.get(m.state) ?? 0) + 1);
  $('status').hidden = !list.length;
  $('status-list').replaceChildren(...['needs', 'unknown', 'progress', 'updated', 'asset'].filter((s) => tally.has(s)).map((s) =>
    h('li', { 'data-state': s }, h('b', {}, String(tally.get(s))), h('span', {}, data.states[s].label))
  ));

  const order = installOrder(list);
  const missing = [...new Set(list.flatMap((m) => m.own).filter((n) => !list.some((m) => m.name === n)))];
  const ext = [...new Set(list.flatMap((m) => m.ext))];
  $('order').hidden = !list.length;
  const fw = (name: string) => {
    const f = data.frameworks[name];
    return h('span', f ? { 'data-state': f.fresh ? 'updated' : 'unknown' } : {}, f ? `${name} v${f.version}` : name);
  };
  const add = (name: string) => {
    const b = h('button', { type: 'button', class: 'step__add' }, `ADD ${name.toUpperCase()}`);
    b.addEventListener('click', () => { picked.add(idByName.get(name)!); commit(); });
    return b;
  };
  const first = ext.length || missing.length
    ? [h('li', { class: 'step' }, h('span', { class: 'step__n' }, '01'), h('span', { class: 'step__text' },
        h('span', { class: 'step__name' }, 'Requirements first'),
        h('span', { class: 'tags' }, ...ext.map(fw)),
        ...(missing.length ? [h('span', { class: 'step__meta' }, 'ALSO NEEDS ', ...missing.map(add))] : [])))]
    : [];
  $('steps').replaceChildren(...first, ...order.map(({ mod: m, after }, i) => h('li', { class: 'step', 'data-state': m.state, ...(isNew(m.updated) ? { 'data-new': '' } : {}) },
    h('span', { class: 'step__n' }, String(i + first.length + 1).padStart(2, '0')),
    h('span', { class: 'step__text' },
      h('a', { class: 'step__name', href: m.url }, `${m.name} `, h('span', { class: 'ver' }, `v${m.version}`), ' ', h('span', { class: 'newtag' }, 'NEW')),
      h('span', { class: 'step__meta' }, h('span', { class: 'step__state' }, m.tag), ...(after.length ? [h('span', {}, `AFTER ${after.join(', ').toUpperCase()}`)] : [])))
  )));
  return order;
}

let order: ReturnType<typeof renderMods> = [];

function render() {
  renderChips();
  $('empty').hidden = picked.size > 0;
  $('verdict').hidden = picked.size === 0;
  renderClashes();
  order = renderMods([...picked].filter((k) => k in data.mods));
}

for (const c of chips) c.addEventListener('click', () => {
  const k = c.dataset.key!;
  if (!picked.delete(k)) picked.add(k);
  commit();
});
$('find').addEventListener('input', (e) => { find = (e.target as HTMLInputElement).value; renderChips(); });
$('clear').addEventListener('click', () => { picked.clear(); commit(); });
$('adopt').addEventListener('click', () => { saveStack(picked); location.href = location.pathname; });

copyButton($('share'), () => `${location.origin}${location.pathname}?s=${[...picked].map(encodeURIComponent).join(',')}`);
copyButton($('copy'), () => order.map(({ mod }) => `${mod.name}: ${mod.url}`).join('\n'));
addEventListener('cx-stack', () => {
  if (shared !== null) return;
  picked.clear();
  for (const k of stack) picked.add(k);
  render();
});

render();
