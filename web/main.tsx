import { render } from '@solidjs/web';
import { App } from './App.tsx';
import type { LegacyApp } from './legacy/LegacyHost.tsx';

const legacyEntry = document.querySelector<HTMLLinkElement>('link[rel="modulepreload"][href^="/app.js"]');
if (!legacyEntry) throw new Error('index.html no precarga /app.js');
const legacy: LegacyApp = await import(legacyEntry.href);
render(() => <App legacy={legacy} />, document.body);
