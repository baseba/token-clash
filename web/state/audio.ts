import { music as musicModule, notify } from '../served.ts';
import { storage } from './storage.ts';

export const music = musicModule.createPlayer({ storage });
export const notifier = notify.createNotifier();

const TAB_MUSIC: Record<string, string> = { '/': 'tab:home', '/coleccion': 'tab:collection', '/pokedex': 'tab:pokedex', '/stats': 'tab:stats', '/perfil': 'tab:shop', '/reciclaje': 'tab:recycling' };
const SECTION_MUSIC: [prefix: string, track: string][] = [
  ['/t/', 'tab:home'],
  ['/b/', 'prep'],
  ['/entrenador/', 'tab:stats'],
];

export function musicFor(pathname: string): string | null {
  return TAB_MUSIC[pathname] ?? SECTION_MUSIC.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? null;
}

const CLICKABLE = 'button, a[href], [role="button"], [role="tab"], summary';
const CLOSES = '.info-close, .dex-close, .seat-x, .cell-remove';

export function clickSound(el: HTMLElement): string | null {
  if (el.dataset.sfx) return el.dataset.sfx === 'none' ? null : el.dataset.sfx;
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return null;
  if (el.matches('.danger')) return 'danger';
  if (el.matches(CLOSES)) return 'back';
  if (el.hasAttribute('aria-expanded')) return el.getAttribute('aria-expanded') === 'true' ? 'back' : 'open';
  if (el.hasAttribute('aria-haspopup')) return 'open';
  if (el.matches('.primary')) return 'confirm';
  return 'select';
}

export function listenForAudio(doc: Document = document): () => void {
  const unlock = () => music.unlock();
  const click = (event: Event) => {
    const el = (event.target as Element | null)?.closest?.<HTMLElement>(CLICKABLE);
    const kind = el && clickSound(el);
    if (kind) void music.ui(kind);
  };
  const UNLOCKING = ['pointerdown', 'keydown'];
  UNLOCKING.forEach((type) => doc.addEventListener(type, unlock, { capture: true }));
  doc.addEventListener('click', click, { capture: true });
  return () => {
    UNLOCKING.forEach((type) => doc.removeEventListener(type, unlock, { capture: true }));
    doc.removeEventListener('click', click, { capture: true });
  };
}
