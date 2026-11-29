import { render } from '@solidjs/web';
import { App } from './App.tsx';
import type { LegacyApp } from './legacy/LegacyHost.tsx';
import { importServed, upstream } from './served.ts';
import { takeKeyFromFragment } from './state/session.ts';

takeKeyFromFragment();
upstream.fallBackToRaw(document);
const legacy = await importServed<LegacyApp>('/app.js');
const root = document.getElementById('solid-root');
if (!root) throw new Error('index.html no tiene #solid-root');
root.replaceChildren();
render(() => <App legacy={legacy} />, root);
