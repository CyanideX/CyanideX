import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const git = (cwd, ...args) => run('git', args, { cwd }).then((r) => r.stdout.trim());
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const reason = (e) => {
  const lines = (e.stderr || e.message || String(e)).trim().split('\n');
  return (lines.find((l) => /^(fatal|error):/.test(l)) ?? lines.pop()).replace(/^(fatal|error):\s*/, '');
};

// The real admin and its save endpoint only exist under npm run admin. Everywhere else, /admin/ is a page that links to it
export default function localAdmin() {
  let root = '';
  return {
    name: 'local-admin',
    hooks: {
      'astro:config:setup': ({ command, config, injectRoute }) => {
        const local = command === 'dev' && !!process.env.CX_ADMIN;
        if (local) root = fileURLToPath(config.root);
        injectRoute({ pattern: '/admin', entrypoint: fileURLToPath(new URL(local ? './Admin.astro' : './Launch.astro', import.meta.url)) });
      },
      'astro:server:setup': ({ server }) => {
        if (!root) return;
        // Saving would otherwise reload the page and wipe the result
        server.watcher.unwatch([path.join(root, 'data', 'status.json'), path.join(root, 'data', 'reports.json')]);
        server.middlewares.use('/__admin', (req, res) => {
          handle(root, req, res).catch((e) => send(res, 500, { error: reason(e) }));
        });
      }
    }
  };
}

// Any open site can fire requests at localhost, but not with this header: that needs a preflight nothing here answers.
// The host check stops DNS rebinding.
function trusted(req) {
  const host = req.headers.host ?? '';
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false;
  if (req.headers['x-cx-admin'] !== '1') return false;
  const origin = req.headers.origin;
  return !origin || origin === `http://${host}`;
}

function send(res, code, body) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
}

async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 1e6) throw new Error('Too big');
  }
  return JSON.parse(text);
}

// Matched by folder name, so the list of private repos never ships
async function localRepos(root) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const parent = path.join(root, '..');
  const folders = (await readdir(parent, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && existsSync(path.join(parent, d.name, '.git')))
    .map((d) => [norm(d.name), d.name]);
  const mods = JSON.parse(await readFile(path.join(root, 'src', 'data', 'gen', 'mods.json'), 'utf8'));
  const found = new Map();
  for (const m of mods) {
    const name = norm(m.fullName.split(' (')[0]);
    let hits = folders.filter(([f]) => f === name);
    if (!hits.length) hits = folders.filter(([f]) => f.length > 4 && name.startsWith(f));
    if (hits.length > 1) hits = [await newest(parent, hits)];
    if (hits.length) found.set(m.id, hits[0][1]);
  }
  return found;
}

// Two folders can share a name once you drop the dashes (an old repo next to the live one)
async function newest(parent, hits) {
  const dated = await Promise.all(hits.map(async (h) => [Number(await git(path.join(parent, h[1]), 'log', '-1', '--format=%ct').catch(() => 0)), h]));
  return dated.sort((a, b) => b[0] - a[0])[0][1];
}

async function handle(root, req, res) {
  if (!trusted(req)) return send(res, 403, { error: 'Local admin only' });
  const url = new URL(req.url, 'http://local');
  const file = path.join(root, 'data', 'status.json');

  if (req.method === 'GET' && url.pathname === '/status') {
    const status = JSON.parse(await readFile(file, 'utf8'));
    return send(res, 200, { status, branch: await git(root, 'rev-parse', '--abbrev-ref', 'HEAD') });
  }

  if (req.method === 'GET' && url.pathname === '/commits') {
    const since = url.searchParams.get('since') ?? '';
    if (!DATE.test(since)) return send(res, 400, { error: 'Bad date' });
    const counts = {};
    for (const [id, folder] of await localRepos(root)) {
      const commits = await git(path.join(root, '..', folder), 'rev-list', '--count', `--since=${since}`, 'HEAD').then(Number, () => null);
      if (commits !== null) counts[id] = { folder, commits };
    }
    return send(res, 200, { counts });
  }

  if (req.method === 'POST' && url.pathname === '/save') {
    const { text, message } = await body(req);
    const status = JSON.parse(text);
    if (!status.alert || !Array.isArray(status.breaking) || typeof status.kind !== 'object' || typeof status.mods !== 'object') {
      return send(res, 400, { error: 'That isn\u2019t a status file' });
    }
    await writeFile(file, `${JSON.stringify(status, null, 2)}\n`);
    // Committing an unchanged file fails, and the publish should still run
    if (await git(root, 'status', '--porcelain', '--', 'data/status.json')) {
      await git(root, 'commit', '-m', String(message).slice(0, 200) || 'Update mod statuses', '--', 'data/status.json');
    }
    const commit = await git(root, 'rev-parse', '--short', 'HEAD');
    const pushError = await git(root, 'push').then(() => '', reason);
    const publishError = await run(process.execPath, [path.join(root, 'scripts', 'publish.mjs')], { cwd: root, maxBuffer: 1 << 24 }).then(() => '', reason);
    return send(res, 200, { commit, pushed: !pushError, pushError, published: !publishError, publishError });
  }

  send(res, 404, { error: 'Not found' });
}
