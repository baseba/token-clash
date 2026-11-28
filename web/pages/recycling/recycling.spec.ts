import { expect, test } from 'vitest';
import { duplicate } from './recycling.setup.tsx';
import { coinCount, duplicateLabel, easeOutCubic } from './recycling.ts';

test('more tokens drop more coins, from 3 up to 14', () => {
  expect(coinCount(0)).toBe(3);
  expect(coinCount(20_000_000)).toBe(6);
  expect(coinCount(10_000_000_000)).toBe(14);
});

test('the balance eases out: fast at first, settling on the target', () => {
  expect(easeOutCubic(0)).toBe(0);
  expect(easeOutCubic(0.5)).toBe(0.875);
  expect(easeOutCubic(1)).toBe(1);
});

test('a duplicate tells a screen reader its name, rarity, reward and how to shred it', () => {
  expect(duplicateLabel(duplicate('d1', 'Eevee', '133', { shiny: true, rarity: 'legendary', tokens: 90_500_000 }))).toBe('Eevee shiny, Legendario, 90 M. Arrástralo a la trituradora, mantén presionado para arrastrar o presiona Enter.');
});
