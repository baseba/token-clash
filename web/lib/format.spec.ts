import { afterEach, expect, test, vi } from 'vitest';
import { ago, compact, conditionsOf, moveDesc, moveEffects, multText, RARITY, stageMult, STAT_NAME, statBreakdown, tokensM } from './format.ts';
import type { MoveView } from './mon.ts';

const TACKLE: MoveView = { key: 'tackle', name: 'Placaje', desc: 'Un golpe.', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, priority: 0, kind: 'attack', contact: true };

afterEach(() => vi.useRealTimers());

test('compact writes token counts the way the legacy app does, and treats nothing as zero', () => {
  expect(compact(1234)).toBe(new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 }).format(1234));
  expect(compact(null)).toBe('0');
  expect(compact(undefined)).toBe('0');
});

test('tokensM rounds tokens down to whole millions, as the shop and the recycler show them', () => {
  expect(tokensM(29_999_999)).toBe('29 M');
  expect(tokensM(0)).toBe('0 M');
  expect(tokensM(2_500_000_000)).toBe(`${(2500).toLocaleString('es')} M`);
});

test('ago says how long ago in minutes, hours, then days', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-28T12:00:00Z'));
  const now = Date.now();
  expect(ago(now - 30_000)).toBe('recién');
  expect(ago(now + 60_000)).toBe('recién');
  expect(ago(now - 5 * 60_000)).toBe('hace 5 min');
  expect(ago(now - 3 * 3_600_000)).toBe('hace 3 h');
  expect(ago(now - 72 * 3_600_000)).toBe('hace 3 días');
});

test('the labels match the ones the legacy screens show', () => {
  expect(RARITY.legendary).toBe('Legendaria');
  expect(STAT_NAME).toEqual({ hp: 'PS', atk: 'Ataque', def: 'Defensa', satk: 'At. Esp.', sdef: 'Def. Esp.', spd: 'Velocidad' });
});

test('a stage multiplies by 2/2 steps, and accuracy and evasion by 3/3 steps', () => {
  expect(stageMult('atk', 2)).toBe(2);
  expect(stageMult('atk', -1)).toBeCloseTo(2 / 3);
  expect(stageMult('acc', 1)).toBeCloseTo(4 / 3);
  expect(multText('atk', 1)).toBe('×1.5');
  expect(multText('atk', 2)).toBe('×2');
  expect(multText('def', -1)).toBe('×0.67');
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
      secondary: [{ chance: 10, status: 'brn', flinch: true, confuse: true, boosts: { def: -1 }, self: { atk: 1, spd: 1 } }],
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
  expect(moveEffects({ ...TACKLE, key: 'attract', kind: 'status', contact: false, desc: 'Enamora.' })).toEqual(['Enamora.', 'Solo funciona entre un macho y una hembra.']);
});

test('a move keeps its own description unless its type or power is resolved for the card', () => {
  expect(moveDesc(TACKLE)).toBe('Un golpe.');
  expect(moveDesc({ ...TACKLE, key: 'hidden-power', type: 'fire', category: 'special', power: 60, contact: false })).toBe('Ataque especial de tipo Fuego, 60 de poder (el tipo cambia según la naturaleza).');
  expect(moveDesc({ ...TACKLE, key: 'return', power: 102 })).toBe('Ataque físico de tipo Normal, 102 de poder (con amistad al máximo). Hace contacto.');
  expect(moveDesc({ ...TACKLE, key: undefined, id: 'nature-power' })).toMatch(/^Sin campo activo usa Triataque/);
});

test('the conditions list the major status first and then each active volatile with its value', () => {
  expect(conditionsOf({ status: 'tox', volatiles: { perish: 3, confusion: true, substitute: false, bound: 'Onix', unknownThing: true } })).toEqual([
    { key: 'tox', icon: 'poison', name: 'Gravemente envenenado', short: 'Tóxico', desc: 'Pierde cada vez más PS al final de cada turno: 1/16, luego 2/16, 3/16…' },
    { key: 'perish', icon: 'note', name: 'Canto mortal: 2', desc: 'Se debilitará en 2 turnos si no sale del combate.' },
    { key: 'confusion', icon: 'spiral', name: 'Confuso', desc: 'Durante unos turnos puede golpearse a sí mismo en vez de atacar (1 de cada 3 veces).' },
    { key: 'bound', icon: 'chain', name: 'Apresado', desc: 'Onix le quita 1/8 de sus PS cada turno y no lo deja cambiar, por 4 o 5 turnos.' },
  ]);
  expect(conditionsOf({ status: null })).toEqual([]);
});
