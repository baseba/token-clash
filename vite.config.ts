import { defineConfig, type Plugin } from 'vite';
import solid from '@solidjs/vite-plugin';

const NEST = 'http://127.0.0.1:8080';
const SERVED_BY_NEST = ['^/api/(?![^?]*\\.tsx?(?:\\?|$))', '/og', '/healthz', '/shared', '/style.css', '/fonts', '/icons', '/upstream', '/trainers', '/animated', '/overworlds', '/tiles', '/anims', '/backgrounds', '/poketokenbar', '/sprites', '/cries', '/sfx', '/music', '/manifest.webmanifest', '/hazlo-tu.png', '^/[\\w-]+\\.js(?:\\?|$)'];
const DEPLOY_QUERY = /\?v=\w+/;
const VERSIONED_MODULE = '/shared/creature.js';
const VITE_IMPORT_QUERY = /^(\/(?:shared\/)?[\w-]+\.js)\?import&(v=\w+)$/;

const oneInstancePerServedModule: Plugin = {
  name: 'one-instance-per-served-module',
  apply: 'serve',
  async transformIndexHtml(html) {
    const versionedModule = await fetch(`${NEST}${VERSIONED_MODULE}`)
      .then((res) => res.text())
      .catch(() => '');
    const deployQuery = DEPLOY_QUERY.exec(versionedModule)?.[0];
    if (!deployQuery) throw new Error(`Nest todavía no responde ${VERSIONED_MODULE} en ${NEST}: recarga cuando termine de partir`);
    return html.replaceAll('?v=dev', deployQuery);
  },
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const viteImport = VITE_IMPORT_QUERY.exec(req.url ?? '');
      if (!viteImport) return next();
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      res.end(`export * from '${viteImport[1]}?${viteImport[2]}';\n`);
    });
  },
};

export default defineConfig({
  root: 'web',
  publicDir: false,
  plugins: [solid(), oneInstancePerServedModule],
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
