import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawWeighted, fnv1a, hash, rng, shuffled } from './random.js';

const KEYS = Array.from({ length: 6400 }, (_, index) => `run-${index}:${(index * 2654435761) % 9973}`);

function jointCounts(left: string, right: string, modulus: number): number[] {
  const counts = new Array<number>(modulus * modulus).fill(0);
  for (const key of KEYS) counts[(hash(`${key}:${left}`) % modulus) * modulus + (hash(`${key}:${right}`) % modulus)] += 1;
  return counts;
}

test('shuffled keeps every item once and leaves the input alone', () => {
  const items = [1, 2, 3, 4, 5, 6, 7];
  const out = shuffled(items, rng('s'));
  assert.deepEqual([...out].sort(), items);
  assert.deepEqual(items, [1, 2, 3, 4, 5, 6, 7]);
});

test('drawWeighted takes each option as often as its weight says, and removes the one it takes', () => {
  const firsts = { a: 0, b: 0, c: 0 };
  for (let step = 0; step < 100; step++) {
    const options = ['a', 'b', 'c'] as ('a' | 'b' | 'c')[];
    const weights = [70, 25, 5];
    const drawn = drawWeighted(options, weights, () => (step + 0.5) / 100);
    firsts[drawn] += 1;
    assert.ok(options.length === 2 && weights.length === 2 && !options.includes(drawn));
  }
  assert.deepEqual(firsts, { a: 70, b: 25, c: 5 });
});

test('two keys that only differ in their ending draw independently modulo an even number', () => {
  for (const [left, right] of [['mood', 'voice'], ['boss', 'villain'], ['class', 'starter'], ['a', 'b']])
    for (const modulus of [2, 4, 6, 8]) {
      const expected = KEYS.length / modulus ** 2;
      const spread = 5 * Math.sqrt(expected);
      for (const [cell, count] of jointCounts(left, right, modulus).entries())
        assert.ok(Math.abs(count - expected) < spread, `${left}/${right} modulo ${modulus}: pair ${Math.floor(cell / modulus)},${cell % modulus} came up ${count} times, expected about ${expected}`);
    }
});

test('hash keeps its values, so a tower run in progress keeps the floors it drew with them', () => {
  assert.equal(hash(''), 0xab3e7c0b);
  assert.equal(hash('a'), 0x1a80b1b3);
  assert.equal(hash('token-clash'), 0xe1927435);
  assert.equal(hash('run-1:7:1700000000000'), 0x248555ee);
});

test('fnv1a keeps its values: saved Pokémon take their ability, gender, nature and IVs from them, and every seeded stream starts from one', () => {
  assert.equal(fnv1a(''), 0x811c9dc5);
  assert.equal(fnv1a('a'), 0xe40c292c);
  assert.equal(fnv1a('foobar'), 0xbf9cf968);
  assert.equal(rng('s')(), rng(fnv1a('s'))());
});
