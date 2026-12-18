export type Call = 'works' | 'progress' | 'needs';
export type State = 'updated' | 'progress' | 'unknown' | 'needs' | 'asset';
export type Kind = 'script' | 'asset';
export type AlertMode = 'auto' | 'on' | 'off';

export interface ModEntry {
  call?: Call;
  next?: string;
  note?: string;
  /** Baseline build name when the call was made. A new baseline drops the call. */
  patch?: string;
  /** When the call was made. A Nexus update after this drops the call. */
  set?: string;
}

export interface StatusFile {
  /** threshold: mods you've marked as needing an update before auto turns the alert on */
  alert: { mode: AlertMode; head: string; body: string; updated?: string; home: 'yellow' | 'blackwall'; threshold: number };
  /** Hotfix build names that reset statuses like a new patch does. */
  breaking: string[];
  /** Typed in the admin the day a patch drops. A newer build on GOG still wins */
  game: {
    version: string;
    date: string;
    /** Off until I've checked my mods on it. The site sits in Blackwall till then */
    checked: boolean;
  };
  kind: Record<string, Kind>;
  mods: Record<string, ModEntry>;
}

/** Written by Spyglass: mods whose bug reports jumped. Counts and dates only. */
export interface Report {
  people: number;
  bugReports: number;
  latest: string;
}

export interface ReportsFile {
  generated: string | null;
  mods: Record<string, Report>;
}

export interface Build {
  name: string;
  version: string;
  date: string;
  /** Version number without a hotfix letter, 2.31 for 2.31a */
  patch: string;
  kind: 'patch' | 'hotfix';
}

export const STATES: Record<State, { label: string; tag: string; threat: string }> = {
  updated: { label: 'Updated', tag: 'UPDATED', threat: 'NONE' },
  progress: { label: 'Work in progress', tag: 'IN PROGRESS', threat: 'PENDING' },
  unknown: { label: 'Unconfirmed', tag: 'UNCONFIRMED', threat: 'UNKNOWN' },
  needs: { label: 'Needs update', tag: 'NEEDS UPDATE', threat: 'BLACKWALL' },
  asset: { label: 'No update needed', tag: 'NO UPDATE NEEDED', threat: 'LOW' }
};

export const SEVERITY: State[] = ['needs', 'unknown', 'progress', 'updated', 'asset'];

export const VERSION = /^\d+\.\d+/;

export function withCurrent(builds: Build[], game: StatusFile['game']): Build[] {
  if (builds.some((b) => b.version === game.version)) return builds;
  const patch = VERSION.exec(game.version)?.[0] ?? game.version;
  const kind: Build['kind'] = builds.some((b) => b.patch === patch) ? 'hotfix' : 'patch';
  return [{ name: game.version, version: game.version, date: game.date, patch, kind }, ...builds].sort((a, b) => (a.date < b.date ? 1 : -1));
}

export const unchecked = (builds: Build[], game: StatusFile['game']) => !game.checked || builds[0].version !== game.version;

export function baseline(builds: Build[], breaking: string[], game: StatusFile['game']): Build {
  if (unchecked(builds, game)) return builds[0];
  return builds.find((b) => b.kind === 'patch' || breaking.includes(b.name)) ?? builds[builds.length - 1];
}

export function liveCall(entry: ModEntry | undefined, updated: string, base: Build): Call | null {
  if (!entry?.call || entry.patch !== base.name) return null;
  if (entry.set && updated > entry.set) return null;
  return entry.call;
}

export function resolve(updated: string, kind: Kind, entry: ModEntry | undefined, base: Build, report?: Report) {
  const auto: State = kind === 'asset' ? 'asset' : updated.slice(0, 10) >= base.date ? 'updated' : 'unknown';
  const call = liveCall(entry, updated, base);
  // A Nexus update after the reports clears the flag, and any call of yours beats it
  const reported = !call && !!report && report.latest > updated && report.latest.slice(0, 10) >= base.date;
  const state: State = call === 'works' ? 'updated' : call ?? (reported ? 'needs' : auto);
  return { auto, call, state, reported };
}

export function alertOn(mode: AlertMode, confirmed: number, threshold: number) {
  if (mode !== 'auto') return mode === 'on';
  return confirmed >= Math.max(1, threshold);
}

/** Mods other picks depend on go first, otherwise list order */
export function installOrder<T extends { name: string; own: string[] }>(list: T[]) {
  const names = new Set(list.map((m) => m.name));
  const weight = (m: T) => list.filter((o) => o.own.includes(m.name)).length;
  return list
    .map((m, i) => ({ m, i, w: weight(m) }))
    .sort((a, b) => b.w - a.w || a.i - b.i)
    .map(({ m }) => ({ mod: m, after: m.own.filter((n) => names.has(n)) }));
}

export interface ConflictGroup { label: string; why: string; fix?: string }
export interface Pick { key: string; name: string; tags: string[]; mine: boolean; base: boolean }

/** Groups where two or more picked mods fight, then explicit pairs */
export function clashes(picked: Set<string>, picks: Pick[], groups: Record<string, ConflictGroup>, pairs: string[][], exceptions: string[][]) {
  const ok = (a: string, b: string) => exceptions.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const out: { label: string; why: string; fix: string; keys: string[] }[] = [];
  const tags = new Set(picks.flatMap((p) => p.tags));
  for (const tag of tags) {
    const keys = picks.filter((p) => picked.has(p.key) && p.tags.includes(tag)).map((p) => p.key);
    if (keys.length > 1 && !(keys.length === 2 && ok(keys[0], keys[1]))) {
      const g = groups[tag] ?? { label: tag, why: 'These change the same files, so only one can load.' };
      out.push({ label: g.label, why: g.why, fix: g.fix ?? '', keys });
    }
  }
  for (const [a, b] of pairs) if (picked.has(a) && picked.has(b)) out.push({ label: 'Known conflict', why: 'These two don\u2019t work together.', fix: '', keys: [a, b] });
  return out;
}
