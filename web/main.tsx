import { render } from '@solidjs/web';
import { App } from './App.tsx';
import type { LegacyApp } from './legacy/LegacyHost.tsx';
import { importServed } from './served.ts';
import { takeKeyFromFragment } from './state/session.ts';

takeKeyFromFragment();
const legacy = await importServed<LegacyApp>('/app.js');
const root = document.getElementById('solid-root');
if (!root) throw new Error('index.html no tiene #solid-root');
root.replaceChildren();
render(() => <App legacy={legacy} />, root);
