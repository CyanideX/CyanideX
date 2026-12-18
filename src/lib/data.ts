import type { ImageMetadata } from 'astro';
import rawMods from '../data/gen/mods.json';
import rawGame from '../data/gen/game.json';
import site from '../../data/site.json';
import statusJson from '../../data/status.json';
import reportsJson from '../../data/reports.json';
import faqJson from '../../data/faq.json';
import rawConflicts from '../data/gen/conflicts.json';
import { alertOn, baseline, installOrder, resolve, unchecked, withCurrent, SEVERITY, type Build, type Call, type ConflictGroup, type Kind, type Pick, type Report, type ReportsFile, type State, type StatusFile } from './status';

export const status = statusJson as StatusFile;
export const reports = reportsJson as ReportsFile;
export { site };

const images = import.meta.glob<{ default: ImageMetadata }>('../assets/mods/*', { eager: true });
const imageByFile = new Map(Object.entries(images).map(([p, m]) => [p.split('/').pop()!, m.default]));

const SCRIPT_REQS = new Set(site.frameworks.map((f) => f.name));
const SHORT: Record<string, string> = Object.fromEntries(site.frameworks.filter((f) => f.short).map((f) => [f.name, f.short!]));
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

export const shortName = (n: string) => SHORT[n] ?? n.split(/ \(| - /)[0].trim();
const day = (iso: string) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
export const date = (iso: string) => `${day(iso)}, ${iso.slice(0, 4)}`;
export const compact = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K`.replace('.0K', 'K') : String(n);

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');
export const href = (p = '') => BASE + p.replace(/^\//, '');

const builds = withCurrent(rawGame.builds as Build[], status.game);
const base = baseline(builds, status.breaking, status.game);
export const game = {
  version: builds[0].version,
  built: builds[0].date,
  base,
  builds,
  unchecked: unchecked(builds, status.game),
  frameworks: rawGame.frameworks.map((f) => ({ ...f, fresh: f.updated.slice(0, 10) >= base.date }))
};

export const PAGES = [
  { key: 'mods', label: 'Mods', to: 'mods/' },
  { key: 'patch', label: `Patch ${builds[0].version}`, to: 'patch/' },
  { key: 'loadouts', label: 'Loadouts', to: 'loadouts/' },
  { key: 'stack', label: 'My stack', to: 'stack/' },
  { key: 'help', label: 'Help', to: 'help/' }
] as const;
export type PageKey = 'home' | (typeof PAGES)[number]['key'];

export interface Mod {
  id: number;
  name: string;
  sub: string;
  summary: string;
  version: string;
  category: string;
  downloads: number;
  endorsements: number;
  updated: string;
  url: string;
  image?: ImageMetadata;
  own: string[];
  ext: string[];
  usedBy: string[];
  kind: Kind;
  autoKind: Kind;
  state: State;
  auto: State;
  call: Call | null;
  reported: boolean;
  report?: Report;
  next: string;
  note: string;
}

const ownIds = new Set(rawMods.map((m) => m.id));
const modName = (full: string) => full.split(' (')[0].trim();
const nameById = new Map(rawMods.map((m) => [m.id, modName(m.fullName)]));

export const mods: Mod[] = rawMods.map((m) => {
  const own = m.reqs.filter((r) => r.id && ownIds.has(r.id)).map((r) => nameById.get(r.id!)!);
  const ext = m.reqs.filter((r) => !r.id || !ownIds.has(r.id)).map((r) => shortName(r.name));
  const autoKind: Kind = m.reqs.some((r) => SCRIPT_REQS.has(r.name)) ? 'script' : 'asset';
  const kind = status.kind[m.id] ?? autoKind;
  const entry = status.mods[m.id];
  const report = reports.mods[m.id];
  const { auto, call, state, reported } = resolve(m.updated, kind, entry, base, report);
  const sub = /\(([^)]+)\)\s*$/.exec(m.fullName)?.[1] ?? '';
  const summary = m.summary.length > 120 ? m.summary.slice(0, 117).replace(/\s+\S*$/, '') + '...' : m.summary;
  return {
    id: m.id,
    name: modName(m.fullName),
    sub,
    summary,
    version: m.version,
    category: m.category,
    downloads: m.downloads,
    endorsements: m.endorsements,
    updated: m.updated,
    url: `https://www.nexusmods.com/cyberpunk2077/mods/${m.id}`,
    image: m.image ? imageByFile.get(m.image) : undefined,
    own,
    ext,
    usedBy: [],
    kind,
    autoKind,
    state,
    auto,
    call,
    reported,
    report,
    next: entry?.next ?? '',
    note: call ? entry?.note ?? '' : ''
  };
});
for (const m of mods) m.usedBy = mods.filter((o) => o.own.includes(m.name)).map((o) => o.name);

export const byId = new Map(mods.map((m) => [m.id, m]));

// Drop a thumbnail in src/assets/upcoming named after the key and the card picks it up
const teasers = import.meta.glob<{ default: ImageMetadata }>('../assets/upcoming/*', { eager: true });
const teaserByKey = new Map(Object.entries(teasers).map(([p, m]) => [p.split('/').pop()!.replace(/\.\w+$/, ''), m.default]));
export const upcoming = site.upcoming.map((u) => ({ ...u, image: teaserByKey.get(u.key) })).sort((a, b) => a.name.localeCompare(b.name));
export const bySeverity = (a: Mod, b: Mod) => SEVERITY.indexOf(a.state) - SEVERITY.indexOf(b.state) || b.downloads - a.downloads;
export const newest = (a: Mod, b: Mod) => (a.updated < b.updated ? 1 : -1);

export const counts = Object.fromEntries(SEVERITY.map((s) => [s, mods.filter((m) => m.state === s).length])) as Record<State, number>;
export const scripted = mods.filter((m) => m.kind === 'script').length;

export const stats = {
  count: mods.length,
  downloads: compact(mods.reduce((n, m) => n + m.downloads, 0)),
  endorsements: compact(mods.reduce((n, m) => n + m.endorsements, 0))
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// An unchecked patch beats the alert settings
export const alert = game.unchecked
  ? {
      line: `NOT CHECKED YET, ${counts.unknown} UNCONFIRMED`,
      on: true,
      blackwallHome: true,
      head: 'NEW PATCH, NOT CHECKED YET',
      body: `Patch ${game.version} just dropped and I haven\u2019t checked my mods on it yet. Everything here is unconfirmed until I do, so hold off on updating the game if you can.`,
      updated: game.built
    }
  : {
      line: `${plural(counts.needs, 'MOD NEEDS', 'MODS NEED')} AN UPDATE, ${counts.unknown} UNCONFIRMED`,
      on: alertOn(status.alert.mode, mods.filter((m) => m.call === 'needs').length, status.alert.threshold),
      blackwallHome: status.alert.home === 'blackwall',
      head: status.alert.head,
      body: status.alert.body,
      updated: status.alert.updated ?? ''
    };

export const CATEGORIES = [...new Set(mods.map((m) => m.category))].sort(
  (a, b) => mods.filter((m) => m.category === b).length - mods.filter((m) => m.category === a).length
);

export const loadouts = site.loadouts.map((l) => {
  const list = l.mods.map((id) => byId.get(id)).filter((m): m is Mod => !!m);
  const ext = [...new Set(list.flatMap((m) => m.ext))];
  return {
    key: l.key,
    title: l.title,
    mods: installOrder(list),
    ext,
    broken: list.filter((m) => m.state === 'needs').length,
    unsure: list.filter((m) => m.state === 'unknown' || m.state === 'progress').length,
    images: list.map((m) => m.image).filter((i): i is ImageMetadata => !!i).slice(0, 3)
  };
});

export function tagFor(m: Mod) {
  switch (m.state) {
    case 'updated': return m.call === 'works' ? `WORKS ON ${game.version}` : `UPDATED // ${game.version}`;
    case 'progress': return `IN PROGRESS // ${(m.next || game.version).toUpperCase()}`;
    case 'unknown': return `UNCONFIRMED // ${game.version}`;
    case 'needs': return m.reported ? 'NEEDS UPDATE // REPORTED' : 'BLACKWALL // NEEDS AN UPDATE';
    default: return '';
  }
}

export function flavorFor(m: Mod) {
  switch (m.state) {
    case 'updated': return m.call === 'works' ? `WORKS ON ${game.version} // NO UPDATE NEEDED` : `UPDATED // READY FOR ${game.version}`;
    case 'progress': return 'WORK IN PROGRESS // UPDATE ON THE WAY';
    case 'unknown': return `UNCONFIRMED // NO UPDATE SINCE ${game.base.version}`;
    case 'needs': return m.reported ? 'BLACKWALL // PLAYERS ARE REPORTING ISSUES' : `BLACKWALL // BROKEN ON ${game.version}`;
    default: return 'ASSET ONLY // RARELY HIT BY PATCHES';
  }
}

export function noteFor(m: Mod) {
  if (m.note) return m.note;
  if (m.reported) return 'Players are reporting problems since the last update. I\u2019m looking into it.';
  if (m.state === 'progress') return m.next ? `Version ${m.next} is in the works.` : '';
  return m.state === 'asset' ? 'Asset-only mods rarely break on patches. If this one does, it gets marked here.' : '';
}

// Conflict Begone names things its own way: "Nova LUT 4" for Nova LUT 4.0, "FX Begone: Vignette" or "Nova Crowds - Density" for one file of a mod
const norm = (n: string) => n.toLowerCase().replace(/\.0\b/g, '').replace(/[^a-z0-9]/g, '');
const idByNorm = new Map(mods.map((m) => [norm(m.name), m.id]));
const keyOf = (name: string) => String(idByNorm.get(norm(name)) ?? name);

const picksByKey = new Map<string, Pick>(mods.map((m) => [String(m.id), { key: String(m.id), name: m.name, tags: [], mine: true, base: true }]));
for (const e of rawConflicts.entries) {
  const key = keyOf(e.name);
  const pick = picksByKey.get(key) ?? { key, name: e.name, tags: [], mine: idByNorm.has(norm(e.name.split(/:| - /)[0])), base: false };
  pick.tags = [...new Set([...pick.tags, ...e.tags])];
  picksByKey.set(key, pick);
}
const downloads = (p: Pick) => byId.get(Number(p.key))?.downloads ?? -1;

export const conflicts = {
  picks: [...picksByKey.values()].sort((a, b) => downloads(b) - downloads(a) || a.name.localeCompare(b.name)),
  groups: site.conflicts.groups as Record<string, ConflictGroup>,
  pairs: rawConflicts.pairs.map((p) => p.map(keyOf)),
  exceptions: rawConflicts.exceptions.map((p) => p.map(keyOf))
};

/** Who a mod can't share a group with, for its help page */
export function rivalsOf(id: number) {
  const me = picksByKey.get(String(id));
  return (me?.tags ?? []).map((tag) => ({
    label: conflicts.groups[tag]?.label ?? tag,
    names: conflicts.picks.filter((p) => p !== me && p.tags.includes(tag)).map((p) => p.name)
  })).filter((r) => r.names.length);
}

interface Faq { q: string; a: string; tags: string[] }
interface Steps { steps: { head: string; body: string }[]; warn?: string }
/** readyFor: the game version the guide's steps work on. On any other version the fallback shows instead */
interface Guide extends Steps { title: string; readyFor?: string; fallback?: Steps & { note: string } }
interface ModFaq { guide?: Guide; qs: Faq[]; good?: { name: string; why: string }[] }
export interface HelpSection extends Omit<ModFaq, 'guide'> { key: string; name: string; sub: string; mod?: Mod; guide?: Steps & { title: string; note: string } }

const general = faqJson.general as Faq[];
export const helpSections: HelpSection[] = [
  ...(general.length ? [{ key: 'general', name: 'Getting started', sub: 'EVERY MOD', qs: general }] : []),
  ...Object.entries(faqJson.mods as Record<string, ModFaq>).flatMap(([id, f]) => {
    const mod = byId.get(Number(id));
    if (!mod) return [];
    const g = f.guide;
    const stale = g?.readyFor && g.fallback && g.readyFor !== game.version;
    const guide = g && (stale ? { title: g.title, ...g.fallback!, note: g.fallback!.note } : { ...g, note: '' });
    return [{ ...f, guide, key: id, name: mod.name, sub: mod.category.toUpperCase(), mod }];
  })
];
export const hasFaq = new Set(helpSections.map((s) => s.mod?.id));
