import type { FighterView, MajorStatus } from '../../../../../api/mon.ts';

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
