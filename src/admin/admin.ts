import { alertOn, baseline, liveCall, resolve, STATES, unchecked, VERSION, withCurrent, type AlertMode, type Build, type Call, type Kind, type ReportsFile, type State, type StatusFile } from '../lib/status';

type Mod = { id: number; name: string; updated: string; autoKind: Kind };
type Boot = { builds: Build[]; status: StatusFile; reports: ReportsFile; mods: Mod[] };

const boot: Boot = JSON.parse(document.getElementById('admin-data')!.textContent!);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

let ready = false;
let saved = clone(boot.status);
let draft = clone(saved);
let tab: 'look' | 'script' | 'all' = 'look';
let find = '';
let commitTouched = false;
const commits = new Map<number, { folder: string; commits: number }>();
let commitsLoaded = false;

const rows = new Map([...document.querySelectorAll<HTMLTableRowElement>('#rows tr')].map((tr) => [Number(tr.dataset.id), tr]));
const mods = boot.mods;

const buildsOf = (file: StatusFile) => withCurrent(boot.builds, file.game);
const latestOf = (file: StatusFile) => buildsOf(file)[0];
const base = (file: StatusFile) => baseline(buildsOf(file), file.breaking, file.game);
const kindOf = (m: Mod, file: StatusFile) => file.kind[m.id] ?? m.autoKind;

type Resolved = ReturnType<typeof resolve>;
type Snap = Map<number, Resolved>;
function snapshot(file: StatusFile): Snap {
  const b = base(file);
  return new Map(mods.map((m) => [m.id, resolve(m.updated, kindOf(m, file), file.mods[m.id], b, boot.reports.mods[m.id])]));
}
const confirmed = (snap: Snap) => [...snap.values()].filter((r) => r.call === 'needs').length;
const needsLook = (r: Resolved) => (r.state !== 'updated' && r.state !== 'asset') || !!r.call;

async function api(path: string, body?: unknown) {
  const res = await fetch(`/__admin/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-cx-admin': '1', 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? `Local server said ${res.status}`);
  return json;
}

function setCall(m: Mod, call: Call | 'auto') {
  const entry = { ...draft.mods[m.id] };
  if (call === 'auto') {
    delete entry.call; delete entry.patch; delete entry.set; delete entry.note;
  } else {
    Object.assign(entry, { call, patch: base(draft).name, set: new Date().toISOString() });
  }
  if (Object.keys(entry).length) draft.mods[m.id] = entry;
  else delete draft.mods[m.id];
}

function setText(m: Mod, value: string) {
  const entry = { ...draft.mods[m.id] };
  const key = liveCall(draft.mods[m.id], m.updated, base(draft)) === 'progress' ? 'next' : 'note';
  if (value.trim()) entry[key] = value.trim();
  else delete entry[key];
  draft.mods[m.id] = entry;
}

function changes(now: Snap, was: Snap) {
  const out: string[] = [];
  const latest = latestOf(draft);
  if (draft.game.version !== saved.game.version) out.push(`Game version ${draft.game.version}`);
  if (draft.game.checked !== saved.game.checked) out.push(draft.game.checked ? `Mark ${latest.version} as checked` : `${latest.version} back to unconfirmed`);
  if (draft.breaking.includes(latest.name) !== saved.breaking.includes(latest.name))
    out.push(draft.breaking.includes(latest.name) ? `Treat ${latest.version} as a breaking patch` : `Treat ${latest.version} as a hotfix`);
  if (draft.alert.mode !== saved.alert.mode) out.push(`Patch alert ${draft.alert.mode}`);
  if (draft.alert.home !== saved.alert.home) out.push(`${draft.alert.home === 'blackwall' ? 'Blackwall' : 'Yellow'} home page during alerts`);
  if (draft.alert.threshold !== saved.alert.threshold) out.push(`Alert at ${draft.alert.threshold} broken mods`);
  if (draft.alert.head !== saved.alert.head || draft.alert.body !== saved.alert.body) out.push('Update the patch alert message');
  const WORD: Record<string, string> = { works: 'as working', progress: 'as work in progress', needs: 'as needs update' };
  for (const m of mods) {
    const call = now.get(m.id)!.call;
    if (call !== was.get(m.id)!.call) out.push(`Mark ${m.name} ${call ? WORD[call] : 'back to auto'}`);
    else if (draft.mods[m.id]?.note !== saved.mods[m.id]?.note || draft.mods[m.id]?.next !== saved.mods[m.id]?.next) out.push(`Note on ${m.name}`);
    if (kindOf(m, draft) !== kindOf(m, saved)) out.push(`${m.name} counts as ${kindOf(m, draft) === 'script' ? 'a script mod' : 'asset only'}`);
  }
  return out;
}

function counts(snap: Snap) {
  const c: Record<State, number> = { updated: 0, progress: 0, unknown: 0, needs: 0, asset: 0 };
  for (const r of snap.values()) c[r.state]++;
  return c;
}

function paintRow(m: Mod, r: Resolved, b: Build) {
  const tr = rows.get(m.id);
  if (!tr) return;
  const kind = kindOf(m, draft);
  const { call, state, auto, reported } = r;
  const report = boot.reports.mods[m.id];
  tr.dataset.state = state;
  tr.dataset.call = call ?? 'auto';
  tr.classList.toggle('is-edited', JSON.stringify(draft.mods[m.id] ?? null) !== JSON.stringify(saved.mods[m.id] ?? null) || kind !== kindOf(m, saved));
  for (const btn of tr.querySelectorAll<HTMLElement>('[data-call]')) btn.setAttribute('aria-pressed', String(btn.dataset.call === (call ?? 'auto')));
  tr.querySelector('.shows__label')!.textContent = STATES[state].tag;
  tr.querySelector('.why')!.textContent = call ? 'Your call' : reported && report ? `Spyglass: ${report.people} people, ${report.bugReports} bug reports` : auto === 'asset' ? 'Auto, asset only, rarely breaks' : auto === 'updated' ? 'Auto, Nexus update after the patch' : 'Auto, no update since the patch';
  tr.querySelector('.kind')!.textContent = kind === 'script' ? 'SCRIPT MOD' : 'ASSET ONLY';
  const after = m.updated.slice(0, 10) >= b.date;
  const rel = tr.querySelector<HTMLElement>('.rel')!;
  rel.textContent = kind === 'asset' ? 'RARELY BREAKS' : `${after ? 'AFTER' : 'BEFORE'} ${b.version}`;
  rel.classList.toggle('is-after', kind !== 'asset' && after);
  const git = tr.querySelector<HTMLElement>('.git')!;
  const local = commits.get(m.id);
  git.textContent = local ? `${local.commits} ${local.commits === 1 ? 'commit' : 'commits'}` : commitsLoaded ? 'No local repo' : '...';
  tr.querySelector('.repo')!.textContent = local ? `since ${b.version} // ${local.folder}` : '';
  git.classList.toggle('is-work', !after && /^[1-9]/.test(git.textContent));
  const note = tr.querySelector<HTMLInputElement>('.note')!;
  const value = (call === 'progress' ? draft.mods[m.id]?.next : draft.mods[m.id]?.note) ?? '';
  if (note.value !== value && document.activeElement !== note) note.value = value;
  note.disabled = !call;
  note.placeholder = !call ? 'Pick a call first' : call === 'progress' ? 'Version on the way, like 2.0 RC' : call === 'needs' ? 'What broke, when a fix lands' : 'Optional';
  const q = find.trim().toLowerCase();
  const inTab = tab === 'all' || (tab === 'script' ? kind === 'script' : needsLook(r));
  tr.hidden = !inTab || (!!q && !m.name.toLowerCase().includes(q));
}

function paint() {
  const now = snapshot(draft), was = snapshot(saved);
  const b = base(draft);
  for (const m of mods) paintRow(m, now.get(m.id)!, b);
  const c = counts(now);
  for (const s of ['updated', 'progress', 'unknown', 'needs'] as const) $(`n-${s}`).textContent = String(c[s]);
  $('t-look').textContent = String([...now.values()].filter(needsLook).length);
  $('t-script').textContent = String(mods.filter((m) => kindOf(m, draft) === 'script').length);
  $('t-all').textContent = String(mods.length);
  for (const b of document.querySelectorAll<HTMLElement>('[data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));

  const latest = latestOf(draft);
  const gv = $<HTMLInputElement>('game-version');
  if (document.activeElement !== gv) gv.value = draft.game.version;
  gv.classList.toggle('is-bad', !VERSION.test(gv.value.trim()));
  const onGog = boot.builds.find((b) => b.version === draft.game.version);
  $('game-src').textContent = latest.version !== draft.game.version ? `GOG already has ${latest.version}` : onGog ? `On GOG since ${onGog.date}` : `Not on GOG yet, counts from ${draft.game.date}`;
  const chk = $('checked');
  const isChecked = !unchecked(buildsOf(draft), draft.game);
  chk.setAttribute('aria-checked', String(isChecked));
  $('checked-label').textContent = `Checked my mods on ${latest.version}`;
  $('checked-text').textContent = isChecked ? 'Statuses show your calls as normal.' : 'Off. The site is in Blackwall and every script mod shows as unconfirmed.';

  const brk = $('breaking');
  brk.hidden = latest.kind !== 'hotfix';
  $('breaking-label').textContent = `Treat ${latest.version} as a breaking patch`;
  const on = draft.breaking.includes(latest.name);
  brk.setAttribute('aria-checked', String(on));
  if (on && !brk.hidden) {
    const asHotfix = snapshot({ ...draft, breaking: draft.breaking.filter((n) => n !== latest.name) });
    const lost = mods.filter((m) => asHotfix.get(m.id)!.state === 'updated' && now.get(m.id)!.state === 'unknown').length;
    $('breaking-text').textContent = `${lost} updated mods drop to Unconfirmed until they update again.`;
  } else {
    $('breaking-text').textContent = 'Off. Hotfixes keep statuses. A new patch resets them by itself.';
  }

  for (const b of document.querySelectorAll<HTMLElement>('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === draft.alert.mode));
  const showing = alertOn(draft.alert.mode, confirmed(now), draft.alert.threshold);
  const st = $('alert-state');
  const live = alertOn(saved.alert.mode, confirmed(was), saved.alert.threshold);
  for (const b of document.querySelectorAll<HTMLElement>('[data-home]')) b.setAttribute('aria-pressed', String(b.dataset.home === draft.alert.home));
  const th = $<HTMLInputElement>('alert-threshold');
  if (document.activeElement !== th) th.value = String(draft.alert.threshold);
  st.textContent = showing ? (live ? 'SHOWING NOW' : 'SHOWING AFTER PUSH') : live ? 'OFF AFTER PUSH' : 'NOT SHOWING';
  st.classList.toggle('is-on', showing);
  $('alert-help').textContent = {
    auto: `Auto turns the alert on once ${draft.alert.threshold} or more mods are marked as needing an update. Spyglass flags don\u2019t count until you confirm them.`,
    on: 'The home page stays on the alert until you switch it back.',
    off: 'The normal home page shows, whatever the statuses say.'
  }[draft.alert.mode];
  const head = $<HTMLInputElement>('alert-head'), body = $<HTMLTextAreaElement>('alert-body');
  if (document.activeElement !== head) head.value = draft.alert.head;
  if (document.activeElement !== body) body.value = draft.alert.body;

  const list = changes(now, was);
  $('pend-n').textContent = String(list.length);
  $('pend-n').parentElement!.classList.toggle('is-dirty', list.length > 0);
  $('pend-word').textContent = list.length === 1 ? 'CHANGE' : 'CHANGES';
  const commit = $<HTMLInputElement>('commit');
  if (!commitTouched) commit.value = list.length === 0 ? '' : list.length === 1 ? list[0] : `${list[0]} and ${list.length - 1} more`;
  $<HTMLButtonElement>('push').disabled = !ready || !list.length;
  $<HTMLButtonElement>('discard').disabled = !list.length;
  if (!$('push-status').dataset.sticky) status(list.length ? list.join(' // ').toUpperCase() : 'NOTHING TO SAVE. EVERYTHING MATCHES THE REPO.');
}

function status(text: string, tone: '' | 'ok' | 'bad' = '', sticky = false) {
  const el = $('push-status');
  el.textContent = text;
  el.className = `push__status hud${tone ? ` is-${tone}` : ''}`;
  if (sticky) el.dataset.sticky = '1';
  else delete el.dataset.sticky;
}

function connected(ok: boolean, text: string) {
  $('conn').style.setProperty('--st', ok ? 'var(--cyan)' : 'var(--red)');
  $('conn').classList.toggle('ping', ok);
  $('conn-text').textContent = text;
}

async function load() {
  try {
    const json = await api('status');
    saved = json.status;
    draft = clone(saved);
    commitTouched = false;
    ready = true;
    connected(true, `LOCAL // ${json.branch.toUpperCase()}`);
  } catch (e) {
    connected(false, 'LOCAL SERVER NOT RUNNING');
    status('START THIS PAGE WITH NPM RUN ADMIN IN THE CYANIDEX FOLDER.', 'bad', true);
  }
  paint();
  if (ready) loadCommits();
}

async function loadCommits() {
  const { counts: found } = await api(`commits?since=${base(saved).date}`);
  for (const [id, local] of Object.entries(found as Record<string, { folder: string; commits: number }>)) commits.set(Number(id), local);
  commitsLoaded = true;
  paint();
}

function serialize() {
  const out = clone(draft);
  const snap = snapshot(out);
  for (const [id, entry] of Object.entries(out.mods)) {
    const r = snap.get(Number(id));
    if (r && entry.call && !r.call) { delete entry.call; delete entry.patch; delete entry.set; delete entry.note; }
    if (!Object.keys(entry).length) delete out.mods[id];
  }
  if (out.alert.head !== saved.alert.head || out.alert.body !== saved.alert.body) out.alert.updated = new Date().toISOString().slice(0, 10);
  return `${JSON.stringify(out, null, 2)}\n`;
}

async function push() {
  const message = $<HTMLInputElement>('commit').value.trim() || 'Update mod statuses';
  const text = serialize();
  $('pushing').hidden = false;
  status('SAVING AND PUBLISHING, ABOUT 20 SECONDS...', '', true);
  try {
    const res = await api('save', { text, message });
    saved = JSON.parse(text);
    draft = clone(saved);
    commitTouched = false;
    paint();
    if (res.published) status(`SAVED ${res.commit} AND PUBLISHED // LIVE IN A MINUTE OR TWO`, 'ok', true);
    else if (!res.pushed) status(`SAVED ${res.commit} LOCALLY, PUSH FAILED: ${res.pushError}`.toUpperCase(), 'bad', true);
    else status(`SAVED ${res.commit}, PUBLISH FAILED: ${res.publishError}`.toUpperCase(), 'bad', true);
  } catch (e) {
    status(`SAVE FAILED: ${(e as Error).message}`.toUpperCase(), 'bad', true);
  } finally {
    $('pushing').hidden = true;
  }
}

$('rows').addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const tr = target.closest<HTMLTableRowElement>('tr');
  const m = tr && mods.find((x) => x.id === Number(tr.dataset.id));
  if (!m) return;
  const call = target.closest<HTMLElement>('button[data-call]')?.dataset.call;
  if (call) setCall(m, call as Call | 'auto');
  else if (target.closest('.kind')) {
    const flip: Kind = kindOf(m, draft) === 'script' ? 'asset' : 'script';
    if (flip === m.autoKind) delete draft.kind[m.id];
    else draft.kind[m.id] = flip;
  } else return;
  status('', '', false);
  paint();
});
$('rows').addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement;
  const m = mods.find((x) => x.id === Number(input.closest('tr')?.dataset.id));
  if (!m || !input.classList.contains('note')) return;
  setText(m, input.value);
  paint();
});
for (const b of document.querySelectorAll<HTMLElement>('[data-tab]')) b.addEventListener('click', () => { tab = b.dataset.tab as typeof tab; paint(); });
for (const b of document.querySelectorAll<HTMLElement>('[data-mode]')) b.addEventListener('click', () => { draft.alert.mode = b.dataset.mode as AlertMode; paint(); });
$('find').addEventListener('input', (e) => { find = (e.target as HTMLInputElement).value; paint(); });
for (const b of document.querySelectorAll<HTMLElement>('[data-home]')) b.addEventListener('click', () => { draft.alert.home = b.dataset.home as 'yellow' | 'blackwall'; paint(); });
$('alert-threshold').addEventListener('input', (e) => { const n = Math.round(Number((e.target as HTMLInputElement).value)); if (n >= 1) { draft.alert.threshold = n; paint(); } });
$('alert-head').addEventListener('input', (e) => { draft.alert.head = (e.target as HTMLInputElement).value; paint(); });
$('alert-body').addEventListener('input', (e) => { draft.alert.body = (e.target as HTMLTextAreaElement).value; paint(); });
$('game-version').addEventListener('input', (e) => {
  const version = (e.target as HTMLInputElement).value.trim();
  if (!VERSION.test(version)) { paint(); return; }
  draft.game = version === saved.game.version ? clone(saved.game) : { version, date: new Date().toISOString().slice(0, 10), checked: false };
  paint();
});
$('checked').addEventListener('click', () => { draft.game.checked = !draft.game.checked; paint(); });
$('breaking').addEventListener('click', () => {
  const latest = latestOf(draft);
  draft.breaking = draft.breaking.includes(latest.name) ? draft.breaking.filter((n) => n !== latest.name) : [...draft.breaking, latest.name];
  paint();
});
$('commit').addEventListener('input', () => { commitTouched = true; });
$('discard').addEventListener('click', () => { draft = clone(saved); commitTouched = false; status('', '', false); paint(); });
$('push').addEventListener('click', push);
addEventListener('beforeunload', (e) => { if (changes(snapshot(draft), snapshot(saved)).length) e.preventDefault(); });

paint();
load();
