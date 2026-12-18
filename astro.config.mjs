import { defineConfig } from 'astro/config';
import localAdmin from './src/admin/server.mjs';

export default defineConfig({
  site: process.env.SITE_URL || 'https://cyanidex.github.io',
  base: process.env.SITE_BASE || '/',
  trailingSlash: 'always',
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  integrations: [localAdmin()]
});
