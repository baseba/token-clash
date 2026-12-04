import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autopilotAllowed, sideAbandoned, surrenderSettled, type SeatedPlayer } from './partners.js';

const duo: SeatedPlayer[] = [
  { side: 0, human: true },
  { side: 1, human: true },
  { side: 0, human: true },
  { side: 1, human: true },
];
const duoAgainstAi: SeatedPlayer[] = [
  { side: 0, human: true },
  { side: 1, human: false },
  { side: 0, human: true },
];
const solo: SeatedPlayer[] = [
  { side: 0, human: true },
  { side: 1, human: true },
];
const none = new Set<number>();

test('only a person with a partner on their side can go on autopilot', () => {
  assert.deepEqual([0, 1, 2, 3].map((seat) => autopilotAllowed(duo, seat)), [true, true, true, true]);
  assert.deepEqual([0, 1, 2].map((seat) => autopilotAllowed(duoAgainstAi, seat)), [true, false, true]);
  assert.deepEqual([0, 1].map((seat) => autopilotAllowed(solo, seat)), [false, false]);
  assert.equal(autopilotAllowed(duo, 7), false);
});

test('a lone person surrenders at once, but a partner\'s surrender is a vote until the other agrees', () => {
  assert.equal(surrenderSettled(solo, { surrenders: new Set([0]), autopilot: none }, 0), true);
  assert.equal(surrenderSettled(duoAgainstAi, { surrenders: new Set([0]), autopilot: none }, 0), false);
  assert.equal(surrenderSettled(duo, { surrenders: new Set([0]), autopilot: none }, 0), false);
  assert.equal(surrenderSettled(duo, { surrenders: new Set([0, 2]), autopilot: none }, 0), true);
  assert.equal(surrenderSettled(duo, { surrenders: new Set([0, 3]), autopilot: none }, 0), false, 'a rival\'s vote does not count for this side');
});

test('a partner on autopilot cannot keep the side in: the other\'s vote settles it', () => {
  assert.equal(surrenderSettled(duo, { surrenders: new Set([0]), autopilot: new Set([2]) }, 0), true);
  assert.equal(surrenderSettled(duoAgainstAi, { surrenders: new Set([2]), autopilot: new Set([0]) }, 0), true);
});

test('a side with nobody voting never surrenders, even with both partners on autopilot', () => {
  assert.equal(surrenderSettled(duo, { surrenders: none, autopilot: new Set([0, 2]) }, 0), false);
  assert.equal(surrenderSettled(duo, { surrenders: new Set([1]), autopilot: new Set([0, 2]) }, 0), false);
});

test('a side is abandoned when every partner on it is on autopilot', () => {
  assert.equal(sideAbandoned(duo, new Set([0]), 0), false);
  assert.equal(sideAbandoned(duo, new Set([0, 2]), 0), true);
  assert.equal(sideAbandoned(duo, new Set([0, 2]), 1), false);
  assert.equal(sideAbandoned(duoAgainstAi, new Set([0, 2]), 0), true);
  assert.equal(sideAbandoned(solo, new Set([0]), 0), false);
});
