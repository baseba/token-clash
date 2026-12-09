import assert from 'node:assert/strict';
import { before, mock, test } from 'node:test';
import { add } from './calc.js';
import { hookLog, loaded } from './probe.js';

loaded('other.spec.js');

before(() => {
  hookLog().push('other before');
  mock.timers.enable({ apis: ['setTimeout'] });
});

test('adds negatives', () => assert.equal(add(-1, -1), -2));

test('adds zero', () => assert.equal(add(0, 5), 5));

test('needs a downloaded folder', { skip: 'the folder is not downloaded' }, () => assert.fail('a skipped test ran'));

test(() => assert.equal(add(1, 1), 2));
