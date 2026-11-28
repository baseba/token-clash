import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';

const NEST = 'http://127.0.0.1:8080';
const SERVED_BY_NEST = ['^/api/(?![^?]*\\.tsx?(?:\\?|$))', '/og', '/healthz', '/shared', '/style.css', '/icons', '/upstream', '/trainers', '/animated', '/overworlds', '/tiles', '/anims', '/backgrounds', '/poketokenbar', '/sprites', '/cries', '/sfx', '/music', '/manifest.webmanifest', '/hazlo-tu.png', '^/[\\w-]+\\.js(?:\\?|$)'];

export default defineConfig({
  root: 'web',
  publicDir: false,
  plugins: [solid()],
  build: { outDir: '../dist/web', emptyOutDir: true },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      ...Object.fromEntries(SERVED_BY_NEST.map((path) => [path, NEST])),
      '/ws': { target: NEST, ws: true },
    },
  },
});
