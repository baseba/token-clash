import { types } from '../served.ts';
import type { BoostKey, MajorStatus, MoveCategory, MoveSecondary, MoveView, NatureInfo, Rarity, StatKey } from '../api/mon.ts';

export const RARITY: Record<Rarity, string> = { common: 'Común', uncommon: 'Poco común', rare: 'Rara', legendary: 'Legendaria' };
export const CATEGORY: Record<MoveCategory, string> = { physical: 'Físico', special: 'Especial', status: 'Estado' };
export const CATEGORY_ICON: Record<MoveCategory, string> = { physical: 'burst', special: 'spiral', status: 'diamond' };
export const MOVE_ORIGIN = { machine: 'MT/MO', tutor: 'Tutor', egg: 'Huevo', other: 'Otro' };
export const MOVE_ORIGIN_FILTER = { level: 'Por nivel', machine: 'MT / MO', tutor: 'Tutor', egg: 'Huevo', other: 'Otros' };

export const STAT: Record<BoostKey, [short: string, word: string]> = { atk: ['ATQ', 'ataque'], def: ['DEF', 'defensa'], satk: ['AT.E', 'ataque especial'], sdef: ['DF.E', 'defensa especial'], spd: ['VEL', 'velocidad'], acc: ['PRE', 'precisión'], eva: ['EVA', 'evasión'] };
export const STAT_SHORT: Record<StatKey, string> = { hp: 'PS', atk: 'Atq', def: 'Def', satk: 'AtE', sdef: 'DfE', spd: 'Vel' };
export const STAT_ROWS: [label: string, key: StatKey][] = [['PS', 'hp'], ['Ataque', 'atk'], ['Defensa', 'def'], ['At. Esp.', 'satk'], ['Def. Esp.', 'sdef'], ['Velocidad', 'spd']];
export const STAT_NAME = Object.fromEntries(STAT_ROWS.map(([label, key]) => [key, label])) as Record<StatKey, string>;
export const INFLICT: Record<MajorStatus, string> = { brn: 'quemar', par: 'paralizar', psn: 'envenenar', tox: 'envenenar gravemente', frz: 'congelar', slp: 'dormir' };
export const STAT_THE: Record<BoostKey, string> = { atk: 'el ataque', def: 'la defensa', satk: 'el ataque especial', sdef: 'la defensa especial', spd: 'la velocidad', acc: 'la precisión', eva: 'la evasión' };

export function statBreakdown(key: StatKey, base: number, ev: number, nature: NatureInfo | null | undefined): string {
  const effect = nature?.up === key ? ' · naturaleza +10 %' : nature?.down === key ? ' · naturaleza −10 %' : '';
  return `Base ${base} · EVs ${ev} (+${Math.floor(ev / 4)})${effect}`;
}

export const RESOLVED_MOVES: Record<string, string> = { 'hidden-power': 'el tipo cambia según la naturaleza', 'revelation-dance': 'su primer tipo', return: 'con amistad al máximo', frustration: 'con amistad al máximo' };

export function moveDesc(move: MoveView): string {
  const key = move.key ?? move.id ?? '';
  if (key === 'nature-power') return 'Sin campo activo usa Triataque: ataque especial de tipo Normal, 80 de poder, con 20% de paralizar, quemar o congelar. Con un campo, usa el ataque de ese campo.';
  if (!RESOLVED_MOVES[key]) return move.desc;
  const extra = moveEffects(move).join(' ');
  return `Ataque ${move.category === 'physical' ? 'físico' : 'especial'} de tipo ${types.typeLabel(move.type)}, ${move.power} de poder (${RESOLVED_MOVES[key]}).${extra ? ` ${extra}` : ''}`;
}

const boostKeys = (boosts: object): BoostKey[] => Object.keys(boosts) as BoostKey[];

function secondaryEffects(secondary: MoveSecondary): string[] {
  const { chance } = secondary;
  if ('status' in secondary) return [`${chance}% de ${INFLICT[secondary.status]}.`];
  if ('flinch' in secondary) return [`${chance}% de hacer retroceder (solo si golpea antes que el rival).`];
  if ('confuse' in secondary) return [`${chance}% de confundir.`];
  if ('boosts' in secondary) return boostKeys(secondary.boosts).map((key) => `${chance}% de bajar ${STAT_THE[key]} del rival.`);
  return [`${chance}% de subir su ${boostKeys(secondary.self).map((key) => STAT[key][1]).join(', ')}.`];
}

export function moveEffects(move: MoveView): string[] {
  const effects: string[] = [];
  if (move.category === 'status') effects.push(move.desc);
  if ((move.priority ?? 0) > 0) effects.push('Ataca primero.');
  if (move.contact) effects.push('Hace contacto.');
  if (move.key === 'attract') effects.push('Solo funciona entre un macho y una hembra.');
  if (move.category === 'status') return effects;
  if (move.multihit) effects.push('Golpea de 2 a 5 veces.');
  if (move.crit) effects.push('Alta probabilidad de golpe crítico.');
  effects.push(...(move.secondary ?? []).flatMap(secondaryEffects));
  for (const [key, change] of Object.entries(move.self ?? {}) as [BoostKey, number][]) {
    effects.push(`${change < 0 ? 'Baja' : 'Sube'} su ${STAT[key][1]}${Math.abs(change) > 1 ? ` ${Math.abs(change)} niveles` : ''}.`);
  }
  if (move.recoil) effects.push('El usuario recibe 1/3 del daño como retroceso.');
  if (move.drain) effects.push(`Recupera el ${Math.round(move.drain * 100)}% del daño causado.`);
  if (move.breaksScreens) effects.push('Rompe Reflejo, Pantalla de Luz y Velo Aurora antes de golpear.');
  return effects;
}
