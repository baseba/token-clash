import { api } from '../../api/client.ts';
import { tokensM } from '../../lib/format.ts';
import type { Gender, Rarity } from '../../api/mon.ts';
import { savestore } from '../../served.ts';
import { me, setMe, type Me, type ShopSummary } from '../../auth/session.ts';
import { storage } from '../../state/storage.ts';

export interface DuplicateMon {
  id: string;
  name: string;
  sprite: string;
  rarity: Rarity;
  shiny: boolean;
  gender: Gender | null;
  level: number;
  tokens: number;
}

export interface RecycledMon {
  id: string;
  name: string;
  sprite: string;
  rarity: Rarity;
  shiny: boolean;
  gender: Gender | null;
  tokens: number;
  at: number;
}

export interface Recycling extends ShopSummary {
  duplicates: DuplicateMon[];
  history: RecycledMon[];
}

export const RECYCLE_RARITY: Record<Rarity, string> = { common: 'Común', uncommon: 'Poco común', rare: 'Raro', legendary: 'Legendario' };

export const SHRED_SOUNDS = [
  { sound: 'prsfx-shift-gear.wav', at: 0, gain: 0.6 },
  { sound: 'prsfx-drill-run.wav', at: 120, gain: 0.55 },
  { sound: 'prsfx-gear-grind.wav', at: 200, gain: 0.7 },
  { sound: 'prsfx-crunch.wav', at: 420, gain: 0.65 },
  { sound: 'prsfx-pay-day1.wav', at: 950, gain: 0.7 },
];
export const SHRED_CUES_MS = 1900;
export const SHRED_CRY_MS = 380;
export const SHRED_STRIPS = 9;
export const HOLD_TO_DRAG_MS = 220;
export const EDGE_SCROLL_ZONE = 90;
export const SHOWN_HISTORY = 50;

const RESCANNED_KEY = 'tc_rescanned';

export async function rescanSave(): Promise<void> {
  const stored: { text?: string; savedAt?: number } | null = await savestore.storedSave();
  const user = me();
  if (!stored?.text || !user) return;
  const mark = `${user.id}:${stored.savedAt}`;
  if (storage.getItem(RESCANNED_KEY) === mark) return;
  try {
    setMe((await api<{ me: Me }>('/api/import', { method: 'POST', body: { save: stored.text } })).me);
  } catch {
    return;
  }
  storage.setItem(RESCANNED_KEY, mark);
}

export const duplicateLabel = (mon: DuplicateMon): string =>
  `${mon.name}${mon.shiny ? ' shiny' : ''}, ${RECYCLE_RARITY[mon.rarity]}, ${tokensM(mon.tokens)}. Arrástralo a la trituradora, mantén presionado para arrastrar o presiona Enter.`;

export const coinCount = (tokens: number): number => Math.min(14, 3 + Math.round(Math.log2(tokens / 20_000_000 + 1) * 3));

export const easeOutCubic = (progress: number): number => 1 - (1 - progress) ** 3;

export function animateOnce(element: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions): Promise<unknown> {
  if (typeof element.animate !== 'function') return Promise.resolve();
  return element.animate(keyframes, options).finished;
}

export interface Scheduler {
  later(run: () => void, ms: number): () => void;
  frame(run: (now: number) => void): number;
  cancelFrame(frame: number): void;
  stop(): void;
}

export function createScheduler(): Scheduler {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const frames = new Set<number>();
  return {
    later(run, ms) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        run();
      }, ms);
      timers.add(timer);
      return () => {
        timers.delete(timer);
        clearTimeout(timer);
      };
    },
    frame(run) {
      const frame = requestAnimationFrame((now) => {
        frames.delete(frame);
        run(now);
      });
      frames.add(frame);
      return frame;
    },
    cancelFrame(frame) {
      frames.delete(frame);
      cancelAnimationFrame(frame);
    },
    stop() {
      timers.forEach(clearTimeout);
      frames.forEach(cancelAnimationFrame);
      timers.clear();
      frames.clear();
    },
  };
}
