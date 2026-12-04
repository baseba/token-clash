import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { playClass } from './play-class.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('replaying a class keeps it for its whole new duration', () => {
  const element = document.createElement('div');
  playClass(element, 'hit', 600);
  vi.advanceTimersByTime(400);
  playClass(element, 'hit', 600);
  vi.advanceTimersByTime(300);
  expect(element.classList.contains('hit')).toBe(true);
  vi.advanceTimersByTime(300);
  expect(element.classList.contains('hit')).toBe(false);
});

test('two classes on one element each end on their own time', () => {
  const element = document.createElement('div');
  playClass(element, 'hit', 600);
  vi.advanceTimersByTime(200);
  playClass(element, 'shake', 600);
  vi.advanceTimersByTime(400);
  expect(element.classList.contains('hit')).toBe(false);
  expect(element.classList.contains('shake')).toBe(true);
  vi.advanceTimersByTime(200);
  expect(element.classList.contains('shake')).toBe(false);
});
