import { expect, test } from 'vitest';
import { multText, stageMult } from './stages.ts';

test('a stage multiplies by 2/2 steps, and accuracy and evasion by 3/3 steps', () => {
  expect(stageMult('atk', 2)).toBe(2);
  expect(stageMult('atk', -1)).toBeCloseTo(2 / 3);
  expect(stageMult('acc', 1)).toBeCloseTo(4 / 3);
  expect(multText('atk', 1)).toBe('×1.5');
  expect(multText('atk', 2)).toBe('×2');
  expect(multText('def', -1)).toBe('×0.67');
});
