import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const GEN = path.join(ROOT, 'src/data/gen');
const IMAGES = path.join(ROOT, 'src/assets/mods');
const site = JSON.parse(await readFile(path.join(ROOT, 'data/site.json'), 'utf8'));

const UA = { 'user-agent': 'Mozilla/5.0 (compatible; mod-site-build)' };
const GOG_CYBERPUNK = 1423049311;
const PAGE = 25;

const FIELDS = `modId name summary version status createdAt updatedAt downloads endorsements pictureUrl
      game { domainName }
      modCategory { name }
      modRequirements { nexusRequirements { nodes { modId modName url externalRequirement } } }`;

const QUERY = `query($off: Int) {
  mods(filter: { uploaderId: [{ value: "${site.nexusUploaderId}", op: EQUALS }] }, sort: [{ downloads: { direction: DESC } }], offset: $off, count: ${PAGE}) {
    totalCount
    nodes { ${FIELDS} }
  }
}`;

const toMod = (m) => ({
  id: m.modId,
  fullName: m.name,
  summary: (m.summary || '').trim(),
  version: m.version,
  category: m.modCategory?.name || 'Other',
  downloads: m.downloads,
  endorsements: m.endorsements,
  created: m.createdAt,
  updated: m.updatedAt,
  picture: m.pictureUrl,
  reqs: m.modRequirements.nexusRequirements.nodes.map((r) => ({
    id: r.modId ? Number(r.modId) : null,
    name: r.modName || (r.url ? new URL(r.url).hostname.replace(/^www\./, '') : 'External'),
    url: r.url || null
  }))
});

async function nexus(query, variables) {
  const res = await fetch('https://api.nexusmods.com/v2/graphql', {
    method: 'POST',
    headers: { ...UA, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables })
  });
  if (!res.ok) throw new Error(`Nexus ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(`Nexus: ${json.errors.map((e) => e.message).join('; ')}`);
  return json.data;
}

async function nexusMods() {
  const all = [];
  for (let off = 0; ; off += PAGE) {
    const { nodes, totalCount } = (await nexus(QUERY, { off })).mods;
    all.push(...nodes);
    if (nodes.length < PAGE || all.length >= totalCount) break;
  }
  return all.filter((m) => m.game.domainName === 'cyberpunk2077' && m.status === 'published').map(toMod);
}

// Version names look like 2.5, 2.51, 2.31a, 2.5_RedModFix. Every new number is a patch, a letter or _Fix on the same number is a hotfix
async function gameBuilds() {
  const res = await fetch(`https://content-system.gog.com/products/${GOG_CYBERPUNK}/os/windows/builds?generation=2`, { headers: UA });
  if (!res.ok) throw new Error(`GOG ${res.status}`);
  const items = (await res.json()).items.filter((b) => !b.branch && b.version_name);
  const builds = items
    .map((b) => {
      const patch = /^\d+\.\d+/.exec(b.version_name)?.[0];
      return patch && { name: b.version_name, version: b.version_name.split('_')[0], date: b.date_published.slice(0, 10), patch };
    })
    .filter(Boolean)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const first = new Map();
  for (const b of builds) first.set(b.patch, b);
  for (const b of builds) b.kind = first.get(b.patch) === b ? 'patch' : 'hotfix';
  return { builds: builds.slice(0, 12) };
}

async function byIds(ids) {
  if (!ids.length) return [];
  const query = `query($ids: [CompositeIdInput!]!) { legacyMods(ids: $ids) { nodes { ${FIELDS} } } }`;
  return (await nexus(query, { ids: ids.map((modId) => ({ gameId: 3333, modId })) })).legacyMods.nodes;
}

// Mods I've hidden on Nexus while I update them. The uploader list leaves them out, but Nexus still
// answers for them by id, so they're listed like any other mod. A version in site.json beats Nexus's.
async function addHidden(mods) {
  const nodes = await byIds(site.hidden.map((h) => h.id).filter((id) => !mods.some((m) => m.id === id)));
  for (const h of site.hidden) {
    const node = nodes.find((n) => n.modId === h.id);
    if (!node) { console.log(`  hidden mod ${h.id} not found on Nexus`); continue; }
    mods.push({ ...toMod(node), version: h.version ?? node.version });
  }
}

async function frameworks() {
  const nodes = await byIds(site.frameworks.map((f) => f.id));
  return site.frameworks.map((f) => {
    const n = nodes.find((x) => x.modId === f.id);
    return { id: f.id, name: f.short ?? f.name, version: n?.version ?? '', updated: n?.updatedAt ?? '' };
  });
}

// Conflict Begone's list, so the site and the in-game warning never disagree
async function conflicts() {
  const raw = JSON.parse(await readFile(path.resolve(ROOT, site.conflicts.file), 'utf8'));
  const entries = Object.entries(raw.mods).map(([name, v]) => ({ name, tags: [v].flat().filter((x) => !x.includes('.')) }));
  return { entries, pairs: raw.conflicts ?? [], exceptions: raw.exceptions ?? [] };
}

async function syncImages(mods) {
  await mkdir(IMAGES, { recursive: true });
  const have = new Set(await readdir(IMAGES));
  const keep = new Set();
  for (const m of mods) {
    if (!m.picture) continue;
    const file = path.basename(new URL(m.picture).pathname);
    m.image = file;
    keep.add(file);
    if (have.has(file)) continue;
    const res = await fetch(m.picture, { headers: UA });
    if (!res.ok) throw new Error(`Image for ${m.id}: ${res.status}`);
    await writeFile(path.join(IMAGES, file), Buffer.from(await res.arrayBuffer()));
    console.log(`  image ${file}`);
  }
  for (const file of have) if (!keep.has(file)) await rm(path.join(IMAGES, file));
}

const [mods, game, fw, cb] = await Promise.all([nexusMods(), gameBuilds(), frameworks(), conflicts()]);
await addHidden(mods);
await syncImages(mods);
await mkdir(GEN, { recursive: true });
await writeFile(path.join(GEN, 'mods.json'), JSON.stringify(mods, null, 1));
await writeFile(path.join(GEN, 'game.json'), JSON.stringify({ ...game, frameworks: fw }, null, 1));
await writeFile(path.join(GEN, 'conflicts.json'), JSON.stringify(cb, null, 1));
console.log(`${mods.length} mods (${site.hidden.length} hidden on Nexus), game ${game.builds[0]?.version} (${game.builds[0]?.date})`);
