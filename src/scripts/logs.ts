import { h } from './dom';

const $ = (id: string) => document.getElementById(id)!;

const names: { mods: string[]; frameworks: string[] } = JSON.parse($('help-data').textContent!);
const BAD = /\b(error|exception|failed|fatal|crash(ed)?|unable|cannot|can't)\b/i;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// NovaCity in a folder path or Nova City 2 in a message, whole words only so Ping doesn't match "mapping"
function word(n: string) {
  const base = n.replace(/\s+v?\d+(\.\d+)*$/, '');
  const forms = [...new Set([n, base, n.replace(/[^A-Za-z0-9]/g, ''), base.replace(/[^A-Za-z0-9]/g, '')])];
  return new RegExp(`\\b(${forms.map(esc).join('|')})\\b`, 'i');
}
const mine = names.mods.map((n) => ({ n, re: word(n) }));
const fws = names.frameworks.map((n) => ({ n, re: word(n) }));
const FOLDER = /(?:mods|scripts|plugins|mod)[\\/]([^\\/:"'\s]+)/gi;
const SKIP = /^(cyber_engine_tweaks|red4ext|x64|bin)$/i;
const folderOf = (line: string) => [...line.matchAll(FOLDER)].map((m) => m[1]).filter((d) => !SKIP.test(d) && !/\.\w+$/.test(d)).pop();
const log = $('log') as HTMLTextAreaElement;

const ranked = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k);
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

function read() {
  const errors = log.value.split(/\r?\n/).filter((l) => BAD.test(l));
  const byMod = new Map<string, string[]>();
  const fw = new Map<string, number>();
  const folders = new Map<string, number>();
  for (const line of errors) {
    const m = mine.find((x) => x.re.test(line));
    if (m) { byMod.set(m.n, [...(byMod.get(m.n) ?? []), line.trim().slice(0, 240)]); continue; }
    const f = fws.find((x) => x.re.test(line));
    if (f) bump(fw, f.n);
    const dir = folderOf(line);
    if (dir && !fws.some((x) => x.re.test(dir))) bump(folders, dir);
  }
  const loose = errors.length - [...byMod.values()].reduce((n, l) => n + l.length, 0);
  const elsewhere = [...ranked(folders).slice(0, 2), ...ranked(fw).slice(0, 2)];
  const verdict = !log.value.trim() ? null
    : !errors.length ? { state: 'updated', head: 'No errors found.', sub: 'If the game still acts up, the problem might not be logged. Try the other logs too.' }
    : byMod.size ? { state: 'needs', head: `Looks like one of my mods: ${ranked(new Map([...byMod].map(([k, v]) => [k, v.length]))).join(', ')}.`, sub: `${errors.length - loose} of ${errors.length} error lines name it. Check its help page or post a bug report with this log.` }
    : { state: 'unknown', head: 'Probably not one of my mods.', sub: `None of the ${errors.length} error lines name one.${elsewhere.length ? ` They point at ${elsewhere.join(', ')}.` : ''}` };
  if (!verdict) { $('found').replaceChildren(h('p', { class: 'found__note' }, 'Paste or drop a log first.')); return; }
  $('found').replaceChildren(
    h('p', { class: 'verdict', 'data-state': verdict.state }, verdict.head, h('span', {}, verdict.sub)),
    ...[...byMod].map(([name, lines]) => h('div', { class: 'hit' }, h('p', {}, `${name}: ${lines.length} ${lines.length === 1 ? 'error' : 'errors'}`), h('pre', {}, lines.slice(0, 4).join('\n'))))
  );
}

async function load(files: FileList | null) {
  if (!files?.length) return;
  log.value = (await Promise.all([...files].map((f) => f.text()))).join('\n');
  read();
}

// help.ts clears the search and shows the page on hashchange, which doesn't fire when the hash is already #logs
function openLogs() {
  if (location.hash === '#logs') dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = 'logs';
  $('h-logs').scrollIntoView({ block: 'start' });
}

// Clipboard access can be refused, then they paste into the box by hand
$('paste').addEventListener('click', async () => {
  openLogs();
  try {
    log.value = await navigator.clipboard.readText();
    read();
  } catch {
    log.focus();
  }
});
log.addEventListener('paste', () => setTimeout(read));
$('read').addEventListener('click', read);
$('files').addEventListener('change', (e) => load((e.target as HTMLInputElement).files));
const drop = $('drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); load(e.dataTransfer?.files ?? null); });
