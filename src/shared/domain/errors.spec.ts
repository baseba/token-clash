import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conflict, DomainError, forbidden, gone, invalid, notFound, unauthorized, unavailable } from './errors.js';

test('each domain error says its kind and keeps its message', () => {
  const made = [invalid('a'), unauthorized('b'), notFound('c'), forbidden('d'), conflict('e'), gone('f'), unavailable('g')];
  assert.ok(made.every((error) => error instanceof DomainError && error.name === 'DomainError'));
  assert.deepEqual(
    made.map((error) => [error.kind, error.message]),
    [['invalid', 'a'], ['unauthorized', 'b'], ['not-found', 'c'], ['forbidden', 'd'], ['conflict', 'e'], ['gone', 'f'], ['unavailable', 'g']],
  );
});
