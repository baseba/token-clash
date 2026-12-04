import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { wait } from './motion.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('wait settles once its time has passed', async () => {
  let settled = false;
  const waiting = wait(450).then(() => (settled = true));
  await vi.advanceTimersByTimeAsync(449);
  expect(settled).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await waiting;
  expect(settled).toBe(true);
});

test('aborting a wait settles it at once and leaves no timer behind', async () => {
  const stopped = new AbortController();
  const waiting = wait(450, stopped.signal);
  stopped.abort();
  await waiting;
  expect(vi.getTimerCount()).toBe(0);
});

test('a wait on a signal that was already aborted settles at once without a timer', async () => {
  const stopped = new AbortController();
  stopped.abort();
  await wait(450, stopped.signal);
  expect(vi.getTimerCount()).toBe(0);
});

test('a wait that finishes on time stops listening to its signal', async () => {
  const stopped = new AbortController();
  const removed = vi.spyOn(stopped.signal, 'removeEventListener');
  const waiting = wait(450, stopped.signal);
  await vi.advanceTimersByTimeAsync(450);
  await waiting;
  expect(removed).toHaveBeenCalledWith('abort', expect.any(Function));
});
