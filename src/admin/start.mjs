import { exec } from 'node:child_process';
import { dev } from 'astro';
import { ADMIN_PORT, ADMIN_URL } from './port.mjs';

process.env.CX_ADMIN = '1';
try {
  await dev({ root: new URL('../..', import.meta.url), server: { host: 'localhost', port: ADMIN_PORT, open: '/admin/' }, vite: { server: { strictPort: true } } });
  console.log(`\nAdmin running at ${ADMIN_URL} (Ctrl+C or close this window to stop)\n`);
} catch (e) {
  if (!/in use|EADDRINUSE/i.test(`${e.code} ${e.message}`)) throw e;
  console.log(`Admin is already running, opening ${ADMIN_URL}`);
  exec(process.platform === 'win32' ? `start "" "${ADMIN_URL}"` : `open "${ADMIN_URL}"`);
}
