import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, mock, test } from 'node:test';
import { add, double, lookup } from './calc.js';
import { cover, hookLog, loaded } from './probe.js';

loaded('calc.spec.js');
cover('calc.spec.js body');

before(() => hookLog().push('calc before'));
beforeEach(() => {
  hookLog().push('calc beforeEach');
  mock.timers.enable({ apis: ['setTimeout'] });
});
afterEach(() => {
  hookLog().push('calc afterEach');
  mock.timers.reset();
});
after(() => hookLog().push('calc after'));

test('adds', () => assert.equal(add(2, 3), 5));

test('doubles', () => assert.equal(double(4), 8));

test('looks up', () => assert.equal(lookup('one'), 1));
