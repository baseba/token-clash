import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vitest/config';
import solid from '@solidjs/vite-plugin';

const SERVED_URL = /^\/(shared\/)?([\w-]+\.js)\?v=\w+$/;

const servedFiles: Plugin = {
  name: 'served-files',
  enforce: 'pre',
  resolveId(id) {
    const match = SERVED_URL.exec(id);
    return match ? fileURLToPath(new URL(`${match[1] ? 'shared' : 'public'}/${match[2]}`, import.meta.url)) : null;
  },
};

export default defineConfig({
  plugins: [servedFiles, solid()],
  resolve: { dedupe: ['solid-js', '@solidjs/web', '@solidjs/router'] },
  test: { environment: 'jsdom', include: ['web/**/*.spec.{ts,tsx}'], setupFiles: ['web/served.setup.ts'] },
});
