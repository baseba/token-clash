import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abilityInfo } from './abilities.js';

test('an ability with no battle effect tells the player why', () => {
  const why = (key: string) => abilityInfo(key)?.inert;
  assert.equal(why('pickup'), 'Token Clash no tiene objetos ni bayas.');
  assert.equal(why('plus'), 'Solo actúa sobre aliados, en combates dobles.');
  assert.equal(why('run-away'), 'Solo actúa fuera del combate.');
  assert.equal(why('heavy-metal'), 'Depende de movimientos que no existen en Token Clash.');
  assert.equal(why('embody-aspect'), 'Depende de la teracristalización, que no existe en Token Clash.');
  assert.equal(why('intimidate'), undefined);
});

test('no ability means no ability card', () => {
  assert.equal(abilityInfo(null), null);
  assert.equal(abilityInfo(''), null);
});
