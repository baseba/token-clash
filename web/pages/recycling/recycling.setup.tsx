import { vi } from 'vitest';
import type { DuplicateMon, RecycledMon, Recycling } from './recycling.ts';

const MINUTE = 60_000;

export const duplicate = (id: string, name: string, sprite: string, extra: Partial<DuplicateMon> = {}): DuplicateMon => ({ id, name, sprite, rarity: 'common', shiny: false, gender: null, level: 30, tokens: 30_000_000, ...extra });

export const recycled = (id: string, name: string, sprite: string, extra: Partial<RecycledMon> = {}): RecycledMon => ({ id, name, sprite, rarity: 'common', shiny: false, gender: null, tokens: 30_000_000, at: Date.now() - 10 * MINUTE, ...extra });

export const RECYCLING: Recycling = {
  balance: 500_000_000,
  earned: 600_000_000,
  spent: 100_000_000,
  recycled: 50_000_000,
  total: 550_000_000,
  updatedAt: null,
  owned: [],
  equipped: { ball: null, window: null, frame: null },
  duplicates: [duplicate('d1', 'Pikachu', '25'), duplicate('d2', 'Charizard', '6', { rarity: 'rare', shiny: true, level: 50, tokens: 270_000_000 })],
  history: [recycled('r1', 'Eevee', '133', { rarity: 'uncommon', shiny: true, tokens: 60_000_000 })],
};

export const AFTER_PIKACHU: Recycling = {
  ...RECYCLING,
  balance: 530_000_000,
  recycled: 80_000_000,
  duplicates: [RECYCLING.duplicates[1]],
  history: [recycled('r2', 'Pikachu', '25', { at: Date.now() }), ...RECYCLING.history],
};

export const recyclingRoutes = (recycling: Recycling = RECYCLING): Record<string, (body: unknown) => unknown> => ({
  'GET /api/me/recycling': () => ({ recycling }),
});

export function fakeStoredSave(saved: { text: string; savedAt: number } | null) {
  const database = {
    transaction() {
      const transaction: { oncomplete: (() => void) | null; onerror: (() => void) | null; objectStore: () => { get: () => { result: unknown } } } = {
        oncomplete: null,
        onerror: null,
        objectStore: () => ({
          get: () => {
            const request = { result: saved };
            setTimeout(() => transaction.oncomplete?.());
            return request;
          },
        }),
      };
      return transaction;
    },
  };
  vi.stubGlobal('indexedDB', {
    open() {
      const request: { result: typeof database; onsuccess: (() => void) | null; onerror: (() => void) | null; onupgradeneeded: (() => void) | null } = { result: database, onsuccess: null, onerror: null, onupgradeneeded: null };
      setTimeout(() => request.onsuccess?.());
      return request;
    },
  });
}
