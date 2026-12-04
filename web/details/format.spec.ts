import { expect, test } from 'vitest';
import type { MoveView } from '../api/mon.ts';
import { moveDesc, moveEffects, RARITY, STAT_NAME, statBreakdown } from './format.ts';

const TACKLE: MoveView = { key: 'tackle', name: 'Placaje', desc: 'Un golpe.', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, priority: 0, contact: true };

test('the labels match the ones the legacy screens show', () => {
  expect(RARITY.legendary).toBe('Legendaria');
  expect(STAT_NAME).toEqual({ hp: 'PS', atk: 'Ataque', def: 'Defensa', satk: 'At. Esp.', sdef: 'Def. Esp.', spd: 'Velocidad' });
});

test('the stat breakdown names the EVs and the nature', () => {
  const brave = { key: 'brave', name: 'Audaz', up: 'atk' as const, down: 'spd' as const };
  expect(statBreakdown('atk', 80, 252, brave)).toBe('Base 80 · EVs 252 (+63) · naturaleza +10 %');
  expect(statBreakdown('spd', 45, 0, brave)).toBe('Base 45 · EVs 0 (+0) · naturaleza −10 %');
  expect(statBreakdown('def', 60, 4, null)).toBe('Base 60 · EVs 4 (+1)');
});

test('the effects of a move are listed in the order the legacy card shows them', () => {
  expect(
    moveEffects({
      ...TACKLE,
      priority: 1,
      multihit: true,
      crit: 1,
      secondary: [
        { chance: 10, status: 'brn' },
        { chance: 10, flinch: true },
        { chance: 10, confuse: true },
        { chance: 10, boosts: { def: -1 } },
        { chance: 10, self: { atk: 1, spd: 1 } },
      ],
      self: { satk: -2, def: 1 },
      recoil: 0.33,
      drain: 0.5,
      breaksScreens: true,
    }),
  ).toEqual([
    'Ataca primero.',
    'Hace contacto.',
    'Golpea de 2 a 5 veces.',
    'Alta probabilidad de golpe crítico.',
    '10% de quemar.',
    '10% de hacer retroceder (solo si golpea antes que el rival).',
    '10% de confundir.',
    '10% de bajar la defensa del rival.',
    '10% de subir su ataque, velocidad.',
    'Baja su ataque especial 2 niveles.',
    'Sube su defensa.',
    'El usuario recibe 1/3 del daño como retroceso.',
    'Recupera el 50% del daño causado.',
    'Rompe Reflejo, Pantalla de Luz y Velo Aurora antes de golpear.',
  ]);
  expect(moveEffects({ ...TACKLE, key: 'attract', category: 'status', power: 0, contact: false, desc: 'Enamora.' })).toEqual(['Enamora.', 'Solo funciona entre un macho y una hembra.']);
});

test('a move keeps its own description unless its type or power is resolved for the card', () => {
  expect(moveDesc(TACKLE)).toBe('Un golpe.');
  expect(moveDesc({ ...TACKLE, key: 'hidden-power', type: 'fire', category: 'special', power: 60, contact: false })).toBe('Ataque especial de tipo Fuego, 60 de poder (el tipo cambia según la naturaleza).');
  expect(moveDesc({ ...TACKLE, key: 'return', power: 102 })).toBe('Ataque físico de tipo Normal, 102 de poder (con amistad al máximo). Hace contacto.');
  expect(moveDesc({ ...TACKLE, key: undefined, id: 'nature-power' })).toMatch(/^Sin campo activo usa Triataque/);
});
