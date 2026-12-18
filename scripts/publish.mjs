// No GitHub Actions. Run it by hand, or the admin runs it after a save
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, '.publish');
const BRANCH = 'gh-pages';
// Pages caches HTML for 10 minutes and browsers can hold it longer. An old page still asks for the
// old hashed CSS and JS, so those stay this long after a build stops using them or it loads unstyled
const KEEP_DAYS = 14;
const ASSETS = '_astro';
const git = (args, cwd = root) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const node = (script, args = []) => execFileSync(process.execPath, [path.join(root, script), ...args], { cwd: root, stdio: 'inherit' });

node('scripts/fetch.mjs');
node('node_modules/astro/bin/astro.mjs', ['build']);

if (existsSync(out)) git(['worktree', 'remove', '--force', out]);
git(['worktree', 'prune']);
// Detached, so main stays the only local branch
if (git(['ls-remote', '--heads', 'origin', BRANCH]) !== '') {
  git(['fetch', 'origin', BRANCH]);
  git(['worktree', 'add', '--detach', out, `origin/${BRANCH}`]);
} else {
  git(['worktree', 'add', '--detach', out]);
  git(['checkout', '--orphan', 'site'], out);
}

try {
  const LEDGER = '.retired.json';
  const ledgerFile = path.join(out, ASSETS, LEDGER);
  const retired = existsSync(ledgerFile) ? JSON.parse(readFileSync(ledgerFile, 'utf8')) : {};
  const now = Date.now();
  const fresh = new Set(readdirSync(path.join(root, 'dist', ASSETS)));
  for (const entry of readdirSync(out)) if (entry !== '.git' && entry !== ASSETS) rmSync(path.join(out, entry), { recursive: true, force: true });
  for (const file of existsSync(path.join(out, ASSETS)) ? readdirSync(path.join(out, ASSETS)) : []) {
    if (file === LEDGER) continue;
    if (fresh.has(file)) { delete retired[file]; continue; }
    retired[file] ??= now;
    if (now - retired[file] > KEEP_DAYS * 864e5) { rmSync(path.join(out, ASSETS, file)); delete retired[file]; }
  }
  cpSync(path.join(root, 'dist'), out, { recursive: true });
  writeFileSync(ledgerFile, JSON.stringify(retired, null, 1));
  writeFileSync(path.join(out, '.nojekyll'), '');
  git(['add', '-A'], out);
  if (git(['status', '--porcelain'], out)) {
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    git(['commit', '-m', `Site update ${stamp} UTC`], out);
    git(['push', 'origin', `HEAD:refs/heads/${BRANCH}`], out);
    console.log(`Published to ${BRANCH}`);
  } else {
    console.log('Nothing changed, nothing to publish');
  }
} finally {
  git(['worktree', 'remove', '--force', out]);
}
