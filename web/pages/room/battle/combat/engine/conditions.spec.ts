import { expect, test } from 'vitest';
import { conditionsOf } from './conditions.ts';

test('the conditions list the major status first and then each active volatile with its value', () => {
  expect(conditionsOf({ status: 'tox', volatiles: { perish: 3, confusion: true, substitute: false, bound: 'Onix', unknownThing: true } })).toEqual([
    { key: 'tox', icon: 'poison', name: 'Gravemente envenenado', short: 'Tóxico', desc: 'Pierde cada vez más PS al final de cada turno: 1/16, luego 2/16, 3/16…' },
    { key: 'perish', icon: 'note', name: 'Canto mortal: 2', desc: 'Se debilitará en 2 turnos si no sale del combate.' },
    { key: 'confusion', icon: 'spiral', name: 'Confuso', desc: 'Durante unos turnos puede golpearse a sí mismo en vez de atacar (1 de cada 3 veces).' },
    { key: 'bound', icon: 'chain', name: 'Apresado', desc: 'Onix le quita 1/8 de sus PS cada turno y no lo deja cambiar, por 4 o 5 turnos.' },
  ]);
  expect(conditionsOf({ status: null })).toEqual([]);
});
