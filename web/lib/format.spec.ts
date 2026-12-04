import { afterEach, expect, test, vi } from 'vitest';
import { ago, compact, tokensM } from './format.ts';

afterEach(() => vi.useRealTimers());

test('compact writes token counts the way the legacy app does, and treats nothing as zero', () => {
  expect(compact(1234)).toBe(new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 }).format(1234));
  expect(compact(null)).toBe('0');
  expect(compact(undefined)).toBe('0');
});

test('tokensM rounds tokens down to whole millions, as the shop and the recycler show them', () => {
  expect(tokensM(29_999_999)).toBe('29 M');
  expect(tokensM(0)).toBe('0 M');
  expect(tokensM(2_500_000_000)).toBe(`${(2500).toLocaleString('es')} M`);
});

test('ago says how long ago in minutes, hours, then days', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-28T12:00:00Z'));
  const now = Date.now();
  expect(ago(now - 30_000)).toBe('recién');
  expect(ago(now + 60_000)).toBe('recién');
  expect(ago(now - 5 * 60_000)).toBe('hace 5 min');
  expect(ago(now - 3 * 3_600_000)).toBe('hace 3 h');
  expect(ago(now - 72 * 3_600_000)).toBe('hace 3 días');
});
