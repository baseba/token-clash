import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timers } from './timers.js';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test('a scheduled run fires once after its delay', async () => {
  const timers = new Timers();
  const fired: string[] = [];
  timers.after(5, () => fired.push('first'));
  timers.after(10, () => fired.push('second'));
  await wait(30);
  assert.deepEqual(fired, ['first', 'second']);
});

test('clearing cancels every run still pending, also the ones scheduled from inside a run', async () => {
  const timers = new Timers();
  const fired: string[] = [];
  timers.after(5, () => {
    fired.push('early');
    timers.after(20, () => fired.push('rescheduled'));
  });
  timers.after(25, () => fired.push('late'));
  await wait(12);
  timers.clear();
  await wait(30);
  assert.deepEqual(fired, ['early']);
});
