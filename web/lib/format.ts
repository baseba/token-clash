import { types } from '../served.ts';
import type { BoostKey, FighterView, MajorStatus, MoveCategory, MoveView, NatureInfo, Rarity, StatKey } from './mon.ts';

export const compact = (amount: number | null | undefined): string => new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 }).format(amount || 0);

export function ago(timestamp: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 60) return 'recién';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `hace ${hours} h`;
  return `hace ${Math.round(hours / 24)} días`;
}

export const tokensM = (amount: number): string => `${Math.floor(amount / 1_000_000).toLocaleString('es')} M`;

export const signed = (amount: number): string => `${amount > 0 ? '+' : ''}${amount}`;

export const plural = (amount: number, one: string, many: string): string => `${amount} ${amount === 1 ? one : many}`;

export const RARITY: Record<Rarity, string> = { common: 'Común', uncommon: 'Poco común', rare: 'Rara', legendary: 'Legendaria' };
export const GENDER = { male: { sym: '♂', name: 'Macho' }, female: { sym: '♀', name: 'Hembra' } } as const;
export const CATEGORY: Record<MoveCategory, string> = { physical: 'Físico', special: 'Especial', status: 'Estado' };
export const CATEGORY_ICON: Record<MoveCategory, string> = { physical: 'burst', special: 'spiral', status: 'diamond' };
export const MOVE_ORIGIN = { machine: 'MT/MO', tutor: 'Tutor', egg: 'Huevo', other: 'Otro' };
export const MOVE_ORIGIN_FILTER = { level: 'Por nivel', machine: 'MT / MO', tutor: 'Tutor', egg: 'Huevo', other: 'Otros' };

export interface ConditionInfo {
  icon: string;
  name: string;
  short?: string;
  desc: string;
}

export const STATUS_INFO: Record<MajorStatus, ConditionInfo> = {
  brn: { icon: 'fire', name: 'Quemado', desc: 'Pierde 1/16 de sus PS al final de cada turno y sus ataques físicos hacen la mitad de daño.' },
  par: { icon: 'bolt', name: 'Paralizado', desc: 'Su velocidad baja a la mitad y cada turno tiene 25% de probabilidad de no poder moverse.' },
  psn: { icon: 'poison', name: 'Envenenado', desc: 'Pierde 1/8 de sus PS al final de cada turno.' },
  tox: { icon: 'poison', name: 'Gravemente envenenado', short: 'Tóxico', desc: 'Pierde cada vez más PS al final de cada turno: 1/16, luego 2/16, 3/16…' },
  slp: { icon: 'sleep', name: 'Dormido', desc: 'No puede moverse durante 1 a 3 turnos.' },
  frz: { icon: 'snow', name: 'Congelado', desc: 'No puede moverse. Cada turno tiene 20% de probabilidad de descongelarse, y un ataque de Fuego lo descongela.' },
};
export type VolatileValue = boolean | number | string;

export const VOLATILE_INFO: Record<string, (value: VolatileValue) => ConditionInfo> = {
  confusion: () => ({ icon: 'spiral', name: 'Confuso', desc: 'Durante unos turnos puede golpearse a sí mismo en vez de atacar (1 de cada 3 veces).' }),
  attract: () => ({ icon: 'heart', name: 'Enamorado', desc: 'Cada turno tiene 50% de probabilidad de no atacar.' }),
  perish: (value) => ({ icon: 'note', name: `Canto mortal: ${Number(value) - 1}`, desc: `Se debilitará en ${Number(value) - 1} ${Number(value) - 1 === 1 ? 'turno' : 'turnos'} si no sale del combate.` }),
  charge: () => ({ icon: 'battery', name: 'Cargado', desc: 'Su próximo ataque Eléctrico tiene el doble de poder.' }),
  flashFire: () => ({ icon: 'fire', name: 'Absorbe Fuego', desc: 'Sus ataques de Fuego son 50% más fuertes.' }),
  disabled: (value) => ({ icon: 'block', name: 'Anulación', desc: `No puede usar ${value} por unos turnos.` }),
  slowStart: () => ({ icon: 'hourglass', name: 'Inicio lento', desc: 'Su Ataque y su Velocidad están a la mitad durante unos turnos.' }),
  bound: (value) => ({ icon: 'chain', name: 'Apresado', desc: `${value} le quita 1/8 de sus PS cada turno y no lo deja cambiar, por 4 o 5 turnos.` }),
  trapped: () => ({ icon: 'chain', name: 'Atrapado', desc: 'No puede cambiar mientras quien lo atrapó siga en combate.' }),
  saltcure: () => ({ icon: 'crystal', name: 'Salazón', desc: 'Pierde 1/8 de sus PS cada turno (1/4 si es de tipo Agua o Acero).' }),
  tarshot: () => ({ icon: 'drop', name: 'Alquitranado', desc: 'Los ataques de Fuego le hacen el doble de daño.' }),
  syrupbomb: (value) => ({ icon: 'drop', name: 'Caramelizado', desc: `Su Velocidad baja al final de cada turno (${value} turnos).` }),
  throatchop: (value) => ({ icon: 'block', name: 'Garganta lastimada', desc: `No puede usar movimientos de sonido (${value} turnos).` }),
  smackdown: () => ({ icon: 'down', name: 'En el suelo', desc: 'Lo derribaron: los ataques de Tierra le afectan.' }),
  noRetreat: () => ({ icon: 'flag', name: 'Bastión Final', desc: 'No puede cambiar de Pokémon.' }),
  substitute: () => ({ icon: 'doll', name: 'Sustituto', desc: 'Un muñeco recibe los ataques en su lugar y bloquea los movimientos de estado del rival.' }),
  taunt: (value) => ({ icon: 'anger', name: 'Provocado', desc: `Solo puede usar ataques (${value} turnos).` }),
  encore: () => ({ icon: 'repeat', name: 'Otra Vez', desc: 'Tiene que repetir su último movimiento.' }),
  torment: () => ({ icon: 'anger', name: 'Tormento', desc: 'No puede usar el mismo movimiento dos veces seguidas.' }),
  healblock: (value) => ({ icon: 'block', name: 'Anticura', desc: `No puede curarse (${value} turnos).` }),
  yawn: () => ({ icon: 'sleep', name: 'Bostezo', desc: 'Se dormirá al final del próximo turno.' }),
  nightmare: () => ({ icon: 'ghost', name: 'Pesadilla', desc: 'Pierde 1/4 de sus PS cada turno mientras duerme.' }),
  curse: () => ({ icon: 'candle', name: 'Maldición', desc: 'Pierde 1/4 de sus PS cada turno.' }),
  focusenergy: () => ({ icon: 'target', name: 'Foco Energía', desc: 'Más probabilidad de golpe crítico.' }),
  ingrain: () => ({ icon: 'leaf', name: 'Arraigo', desc: 'Recupera 1/16 de sus PS cada turno, pero no puede cambiar.' }),
  aquaring: () => ({ icon: 'drop', name: 'Acua Aro', desc: 'Recupera 1/16 de sus PS cada turno.' }),
  magnetrise: (value) => ({ icon: 'magnet', name: 'Levitón', desc: `Inmune a los ataques de Tierra (${value} turnos).` }),
  telekinesis: (value) => ({ icon: 'sparkle', name: 'Telequinesis', desc: `Flota: los ataques no le fallan (${value} turnos).` }),
  foresight: () => ({ icon: 'eye', name: 'Identificado', desc: 'Pierde sus inmunidades de tipo Fantasma y su evasión no cuenta.' }),
  miracleeye: () => ({ icon: 'eye', name: 'Gran Ojo', desc: 'Los ataques Psíquicos le afectan aunque sea Siniestro.' }),
  stockpile: (value) => ({ icon: 'box', name: `Reserva ${value}`, desc: 'Energía acumulada para Escupir o Tragar.' }),
  gastroacid: () => ({ icon: 'flask', name: 'Bilis', desc: 'Su habilidad no tiene efecto.' }),
  uproar: () => ({ icon: 'megaphone', name: 'Alboroto', desc: 'Nadie puede dormirse mientras dure.' }),
  imprison: () => ({ icon: 'lock', name: 'Sellado', desc: 'El rival no puede usar los movimientos que comparten.' }),
};

export interface Condition extends ConditionInfo {
  key: string;
}

export const conditionsOf = (fighter: Pick<FighterView, 'status' | 'volatiles'>): Condition[] => [
  ...(fighter.status && fighter.status in STATUS_INFO ? [{ key: fighter.status, ...STATUS_INFO[fighter.status as MajorStatus] }] : []),
  ...Object.entries(fighter.volatiles ?? {})
    .filter((entry): entry is [string, VolatileValue] => Boolean(entry[1]) && entry[0] in VOLATILE_INFO)
    .map(([key, value]) => ({ key, ...VOLATILE_INFO[key](value) })),
];

export const STAT: Record<BoostKey, [short: string, word: string]> = { atk: ['ATQ', 'ataque'], def: ['DEF', 'defensa'], satk: ['AT.E', 'ataque especial'], sdef: ['DF.E', 'defensa especial'], spd: ['VEL', 'velocidad'], acc: ['PRE', 'precisión'], eva: ['EVA', 'evasión'] };
export const STAT_SHORT: Record<StatKey, string> = { hp: 'PS', atk: 'Atq', def: 'Def', satk: 'AtE', sdef: 'DfE', spd: 'Vel' };
export const STAT_ROWS: [label: string, key: StatKey][] = [['PS', 'hp'], ['Ataque', 'atk'], ['Defensa', 'def'], ['At. Esp.', 'satk'], ['Def. Esp.', 'sdef'], ['Velocidad', 'spd']];
export const STAT_NAME = Object.fromEntries(STAT_ROWS.map(([label, key]) => [key, label])) as Record<StatKey, string>;
export const INFLICT: Record<MajorStatus, string> = { brn: 'quemar', par: 'paralizar', psn: 'envenenar', tox: 'envenenar gravemente', frz: 'congelar', slp: 'dormir' };
export const STAT_THE: Record<BoostKey, string> = { atk: 'el ataque', def: 'la defensa', satk: 'el ataque especial', sdef: 'la defensa especial', spd: 'la velocidad', acc: 'la precisión', eva: 'la evasión' };

export function stageMult(key: StatKey | BoostKey, stage: number): number {
  const base = key === 'acc' || key === 'eva' ? 3 : 2;
  return stage >= 0 ? (base + stage) / base : base / (base - stage);
}

export const multText = (key: StatKey | BoostKey, stage: number): string => `×${stageMult(key, stage).toFixed(2).replace(/\.?0+$/, '')}`;

export function statBreakdown(key: StatKey, base: number, ev: number, nature: NatureInfo | null | undefined): string {
  const effect = nature?.up === key ? ' · naturaleza +10 %' : nature?.down === key ? ' · naturaleza −10 %' : '';
  return `Base ${base} · EVs ${ev} (+${Math.floor(ev / 4)})${effect}`;
}

export const RESOLVED_MOVES: Record<string, string> = { 'hidden-power': 'el tipo cambia según la naturaleza', 'revelation-dance': 'su primer tipo', return: 'con amistad al máximo', frustration: 'con amistad al máximo' };

export function moveDesc(move: MoveView): string {
  const key = move.key ?? move.id ?? '';
  if (key === 'nature-power') return 'Sin campo activo usa Triataque: ataque especial de tipo Normal, 80 de poder, con 20% de paralizar, quemar o congelar. Con un campo, usa el ataque de ese campo.';
  if (!RESOLVED_MOVES[key]) return move.desc;
  const extra = moveEffects({ ...move, kind: 'attack' }).join(' ');
  return `Ataque ${move.category === 'physical' ? 'físico' : 'especial'} de tipo ${types.typeLabel(move.type)}, ${move.power} de poder (${RESOLVED_MOVES[key]}).${extra ? ` ${extra}` : ''}`;
}

const boostKeys = (boosts: object): BoostKey[] => Object.keys(boosts) as BoostKey[];

export function moveEffects(move: MoveView): string[] {
  const effects: string[] = [];
  if (move.kind && move.kind !== 'attack') effects.push(move.desc);
  if ((move.priority ?? 0) > 0) effects.push('Ataca primero.');
  if (move.contact) effects.push('Hace contacto.');
  if (move.multihit) effects.push('Golpea de 2 a 5 veces.');
  if (move.crit) effects.push('Alta probabilidad de golpe crítico.');
  for (const secondary of move.secondary ?? []) {
    if (secondary.status) effects.push(`${secondary.chance}% de ${INFLICT[secondary.status]}.`);
    if (secondary.flinch) effects.push(`${secondary.chance}% de hacer retroceder (solo si golpea antes que el rival).`);
    if (secondary.confuse) effects.push(`${secondary.chance}% de confundir.`);
    for (const key of boostKeys(secondary.boosts ?? {})) effects.push(`${secondary.chance}% de bajar ${STAT_THE[key]} del rival.`);
    if (secondary.self) effects.push(`${secondary.chance}% de subir su ${boostKeys(secondary.self).map((key) => STAT[key][1]).join(', ')}.`);
  }
  for (const [key, change] of Object.entries(move.self ?? {}) as [BoostKey, number][]) {
    effects.push(`${change < 0 ? 'Baja' : 'Sube'} su ${STAT[key][1]}${Math.abs(change) > 1 ? ` ${Math.abs(change)} niveles` : ''}.`);
  }
  if (move.recoil) effects.push('El usuario recibe 1/3 del daño como retroceso.');
  if (move.drain) effects.push(`Recupera el ${Math.round(move.drain * 100)}% del daño causado.`);
  if (move.key === 'attract') effects.push('Solo funciona entre un macho y una hembra.');
  if (move.breaksScreens) effects.push('Rompe Reflejo, Pantalla de Luz y Velo Aurora antes de golpear.');
  return effects;
}
