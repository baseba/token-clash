import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GREETING, clamp, labels, steps } from './counter.js';

test('greets', () => assert.equal(GREETING, 'hello'));

test('counts up to the target', () => assert.equal(steps(3), 3));

test('clamps above ten and keeps the rest', () => {
  assert.equal(clamp(20), 10);
  assert.equal(clamp(5), 5);
});

test('labels the counter', () => assert.deepEqual(labels(), ['ready']));
