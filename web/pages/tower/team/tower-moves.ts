import { CATEGORY, INFLICT } from '../../../details/format.ts';
import type { MoveView, StatKey } from '../../../api/mon.ts';
import type { TowerMon, TowerMove } from '../tower.ts';

export type Tone = 'good' | 'bad' | '';
export type Tag = [tone: Tone, text: string];

const ATTACK_STAT: Partial<Record<MoveView['category'], [stat: StatKey, label: string]>> = { physical: ['atk', 'Ataque'], special: ['satk', 'At. Esp.'] };
const STATUS_WORTH = 45;
const UNKNOWN_POWER = 40;

export function moveWhy(mon: TowerMon, move: MoveView): Tag[] {
  const tags: Tag[] = [];
  if (move.category !== 'status' && move.type && mon.types?.includes(move.type)) tags.push(['good', 'STAB ×1,5']);
  const stat = ATTACK_STAT[move.category];
  if (stat) tags.push([mon.stats?.[stat[0]] >= Math.max(mon.stats?.atk ?? 0, mon.stats?.satk ?? 0) ? 'good' : '', `${CATEGORY[move.category]}: usa su ${stat[1]} (${mon.stats?.[stat[0]]})`]);
  for (const effect of move.category === 'status' ? [] : (move.secondary ?? [])) {
    if ('status' in effect) tags.push(['', `${effect.chance} % ${INFLICT[effect.status]}`]);
    if ('flinch' in effect) tags.push(['', `${effect.chance} % amedrentar`]);
  }
  if ((move.priority ?? 0) > 0) tags.push(['good', 'Va primero']);
  return tags;
}

const moveWorth = (mon: TowerMon, move: MoveView): number => (move.category === 'status' ? STATUS_WORTH : (move.power || UNKNOWN_POWER) * (move.type && mon.types?.includes(move.type) ? 1.5 : 1) * ((move.accuracy || 100) / 100));

export const equippedMoves = (mon: TowerMon): TowerMove[] => mon.known.filter((known) => mon.equipped.includes(known.key));

export const suggestedSwap = (mon: TowerMon): TowerMove | null => [...equippedMoves(mon)].sort((a, b) => moveWorth(mon, a) - moveWorth(mon, b))[0] ?? null;

export function compareTag(mon: TowerMon, known: MoveView, move: MoveView): Tag {
  if (known.category === 'status') return ['', `Sin daño: ${(known.desc ?? '').split('.')[0].toLowerCase() || 'de estado'}`];
  if (!known.power) return ['', 'Daño fijo: vale menos cada nivel'];
  const stab = Boolean(known.type && mon.types?.includes(known.type));
  if (moveWorth(mon, known) >= moveWorth(mon, move)) return ['bad', stab ? 'Más fuerte y del mismo tipo: mejor no' : 'Más fuerte: mejor no'];
  return ['good', stab ? 'Más débil' : 'Más débil y sin STAB'];
}
