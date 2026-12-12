import { STAT } from '../../../../../details/format.ts';
import type { BoostKey, MajorStatus, MoveView } from '../../../../../api/mon.ts';
import type { BattleEventOf } from '../../battle.ts';

export const CHARGE_TEXT: Record<string, string> = {
  'solar-beam': 'absorbe luz solar.',
  'solar-blade': 'absorbe luz solar.',
  fly: 'vuela muy alto.',
  bounce: 'da un gran salto.',
  'sky-drop': 'se eleva por los aires.',
  dig: 'se esconde bajo tierra.',
  dive: 'se sumerge en el agua.',
  'phantom-force': 'desaparece de la vista.',
  'shadow-force': 'desaparece de la vista.',
  'skull-bash': 'agacha la cabeza.',
  'sky-attack': 'se envuelve en una luz intensa.',
  'razor-wind': 'crea un torbellino.',
  geomancy: 'absorbe energía del entorno.',
  'electro-shot': 'acumula electricidad.',
  'meteor-beam': 'concentra energía cósmica.',
  'freeze-shock': 'se rodea de un aire gélido.',
  'ice-burn': 'se rodea de un aire gélido.',
};

export const NOTHING_WHY: Record<string, string> = {
  sameGender: 'los dos son del mismo género',
  genderless: 'uno de los dos no tiene género',
  notFirstTurn: 'solo funciona en su primer turno en combate',
  suckerPunch: 'el rival no iba a atacar',
  upperHand: 'el rival no iba a usar un ataque con prioridad',
  noItem: 'el rival no lleva ningún objeto',
  lostFocus: 'perdió la concentración al recibir un golpe',
  shellTrap: 'no recibió un golpe físico',
  lastResort: 'todavía no usa sus otros movimientos',
  notAsleep: 'el rival no está dormido',
  notAsleepSelf: 'solo se puede usar dormido',
  noTerrain: 'no hay ningún campo activo',
  noType: 'ya no tiene el tipo que necesita',
  noSharedType: 'no comparten ningún tipo',
  lowHp: 'no le quedan suficientes PS',
  substitute: 'el sustituto lo bloquea',
  noBench: 'no hay a quién cambiar',
  noFainted: 'no hay ningún Pokémon debilitado',
  noStockpile: 'no tiene energía reservada',
};

export const STATUS_TEXT: Record<MajorStatus, string> = { brn: 'se quema', par: 'queda paralizado', psn: 'queda envenenado', tox: 'queda gravemente envenenado', slp: 'se duerme', frz: 'se congela' };
export const CURE_TEXT: Record<MajorStatus, string> = { brn: 'ya no está quemado', par: 'ya no está paralizado', psn: 'ya no está envenenado', tox: 'ya no está envenenado', slp: 'se despierta', frz: 'se descongela' };

export interface FieldEffect {
  icon: string;
  name: string;
}

export const WEATHER: Record<string, FieldEffect> = {
  sun: { icon: 'sun', name: 'Sol' },
  rain: { icon: 'rain', name: 'Lluvia' },
  sand: { icon: 'sand', name: 'Tormenta de arena' },
  snow: { icon: 'snow', name: 'Nieve' },
  hail: { icon: 'hail', name: 'Granizo' },
  harshsun: { icon: 'sun', name: 'Sol abrasador' },
  heavyrain: { icon: 'storm', name: 'Diluvio' },
  winds: { icon: 'wind', name: 'Turbulencias' },
};
export const WEATHER_START: Record<string, string> = {
  sun: 'El sol pega fuerte.',
  rain: 'Empieza a llover.',
  sand: 'Se desata una tormenta de arena.',
  snow: 'Empieza a nevar.',
  hail: 'Empieza a granizar.',
  harshsun: 'El sol abrasa: los ataques de Agua se evaporan.',
  heavyrain: 'Cae un diluvio: los ataques de Fuego se apagan.',
  winds: 'Soplan turbulencias que protegen a los Volador.',
};
export const WEATHER_TYPE: Record<string, string> = { sun: 'fire', harshsun: 'fire', rain: 'water', heavyrain: 'water', sand: 'ground', hail: 'ice', snow: 'ice', wind: 'flying' };
export const WEATHER_DESC: Record<string, string> = {
  sun: 'Los ataques de Fuego pegan más fuerte y los de Agua más débil.',
  rain: 'Los ataques de Agua pegan más fuerte y los de Fuego más débil.',
  sand: 'Daña cada turno a quien no sea Roca, Tierra ni Acero. Sube la Defensa Especial de los Roca.',
  snow: 'Sube la Defensa de los Hielo, y Ventisca nunca falla.',
  hail: 'Daña cada turno a quien no sea Hielo, y Ventisca nunca falla.',
  harshsun: 'Como el sol, y además los ataques de Agua se evaporan.',
  heavyrain: 'Como la lluvia, y además los ataques de Fuego se apagan.',
  winds: 'Los ataques muy eficaces contra Volador le pegan normal.',
};

export type ScreenKind = 'reflect' | 'lightscreen' | 'auroraveil';
export const SCREEN: Record<ScreenKind, string> = { reflect: 'Reflejo', lightscreen: 'Pantalla de Luz', auroraveil: 'Velo Aurora' };
export const SCREEN_GUARDS: Record<ScreenKind, string> = { reflect: 'los ataques físicos', lightscreen: 'los ataques especiales', auroraveil: 'los ataques físicos y especiales' };
export const SCREEN_END: Record<string, (name: string, team: string) => string> = {
  time: (name, team) => `${name} del equipo de ${team} se desvanece.`,
  broken: (name, team) => `¡Se rompe ${name} del equipo de ${team}!`,
  defog: (name, team) => `El viento se lleva ${name} del equipo de ${team}.`,
  cleaner: (name, team) => `Antibarrera elimina ${name} del equipo de ${team}.`,
};

export const TERRAIN: Record<string, FieldEffect> = {
  electric: { icon: 'bolt', name: 'Campo Eléctrico' },
  grassy: { icon: 'leaf', name: 'Campo de Hierba' },
  misty: { icon: 'fog', name: 'Campo de Niebla' },
  psychic: { icon: 'orb', name: 'Campo Psíquico' },
};
export const TERRAIN_DESC: Record<string, string> = {
  electric: 'Nadie en el suelo puede dormirse, y sus ataques Eléctricos pegan 30 % más.',
  grassy: 'Quien toca el suelo recupera 1/16 de sus PS cada turno, y sus ataques Planta pegan 30 % más.',
  misty: 'Quien toca el suelo no sufre problemas de estado ni confusión, y los ataques Dragón contra él pegan la mitad.',
  psychic: 'Quien toca el suelo no recibe ataques con prioridad, y sus ataques Psíquicos pegan 30 % más.',
};

export interface RoomEffect extends FieldEffect {
  start: string;
  end: string;
}

export const ROOM: Record<string, RoomEffect> = {
  gravity: { icon: 'planet', name: 'Gravedad', start: 'La gravedad se intensifica.', end: 'La gravedad vuelve a la normalidad.' },
  trickroom: { icon: 'repeat', name: 'Espacio Raro', start: 'El espacio se retuerce: los más lentos atacan primero.', end: 'El espacio vuelve a la normalidad.' },
  wonderroom: { icon: 'question', name: 'Zona Extraña', start: 'Se intercambian la Defensa y la Defensa Especial de todos.', end: 'La Zona Extraña desaparece.' },
  mudsport: { icon: 'mud', name: 'Chapoteo Lodo', start: 'Los ataques Eléctricos se debilitan.', end: 'El efecto de Chapoteo Lodo termina.' },
  watersport: { icon: 'drop', name: 'Hidrochorro', start: 'Los ataques de Fuego se debilitan.', end: 'El efecto de Hidrochorro termina.' },
  fairylock: { icon: 'lock', name: 'Cerrojo Feérico', start: 'Nadie podrá huir durante el próximo turno.', end: 'El cerrojo feérico se abre.' },
  iondeluge: { icon: 'bolt', name: 'Diluvio de plasma', start: 'Cae un diluvio de plasma: los ataques Normales se vuelven Eléctricos.', end: 'El diluvio de plasma se disipa.' },
};
export const ROOM_DESC: Record<string, string> = {
  gravity: 'Todos tocan el suelo: los Volador y los que levitan reciben ataques de Tierra. Los ataques aciertan más y no se puede volar ni saltar.',
  trickroom: 'Los más lentos atacan primero.',
  wonderroom: 'Se intercambian la Defensa y la Defensa Especial de todos.',
  mudsport: 'Los ataques Eléctricos pegan un tercio.',
  watersport: 'Los ataques de Fuego pegan un tercio.',
  fairylock: 'Nadie puede cambiar de Pokémon durante el próximo turno.',
};

const CANT: Record<string, string | ((event: BattleEventOf<'cant'>) => string)> = {
  recharge: 'necesita recargarse.',
  slp: 'está dormido.',
  frz: 'está congelado.',
  par: 'está paralizado: no puede moverse.',
  flinch: '¡retrocede y no puede moverse!',
  attract: 'está enamorado y no ataca.',
  disable: (event) => `no puede usar ${event.move}: está anulado.`,
  taunt: (event) => `está provocado: no puede usar ${event.move}.`,
  healBlock: (event) => `no puede curarse: no usa ${event.move}.`,
  throatChop: (event) => `tiene la garganta lastimada: no usa ${event.move}.`,
  gravity: (event) => `no puede usar ${event.move} con la gravedad.`,
  imprison: (event) => `no puede usar ${event.move}: está sellado.`,
  gorillaTactics: (event) => `no puede usar ${event.move}: solo puede repetir su primer movimiento.`,
};

export function cantText(event: BattleEventOf<'cant'>): string {
  const text = CANT[event.reason];
  return typeof text === 'function' ? text(event) : (text ?? 'no puede moverse.');
}

export function flinchNote(move: MoveView): string | null {
  const chance = move.category === 'status' ? undefined : move.secondary?.find((secondary) => 'flinch' in secondary)?.chance;
  return chance ? `${chance}% de hacer retroceder al rival (pierde su turno) si golpeas antes que él.` : null;
}

export interface SideCondition extends FieldEffect {
  start: (team: string, event: BattleEventOf<'sideStart'>) => string;
  end?: (team: string) => string;
  desc?: string;
}

export const SIDE_COND: Record<string, SideCondition> = {
  spikes: { icon: 'spikes', name: 'Púas', start: (team) => `Hay púas esparcidas alrededor del equipo de ${team}.`, end: (team) => `Desaparecen las púas del lado de ${team}.`, desc: 'Dañan al que entra y toca el suelo (1/8, 1/6 o 1/4 de los PS según las capas).' },
  stealthrock: { icon: 'rock', name: 'Trampa Rocas', start: (team) => `Rocas puntiagudas flotan alrededor del equipo de ${team}.`, end: (team) => `Desaparecen las rocas del lado de ${team}.`, desc: 'Dañan al que entra según su debilidad a Roca.' },
  stickyweb: { icon: 'web', name: 'Red Viscosa', start: (team) => `Una red viscosa se extiende bajo el equipo de ${team}.`, end: (team) => `Desaparece la red viscosa del lado de ${team}.`, desc: 'Baja la Velocidad del que entra y toca el suelo.' },
  tailwind: { icon: 'wind', name: 'Viento Afín', start: (team) => `Sopla un viento afín a favor del equipo de ${team}.`, end: (team) => `Amaina el viento afín del equipo de ${team}.`, desc: 'Duplica la Velocidad del equipo.' },
  safeguard: { icon: 'shield', name: 'Velo Sagrado', start: (team) => `Un velo sagrado protege al equipo de ${team}.`, end: (team) => `Se desvanece el velo sagrado del equipo de ${team}.`, desc: 'Protege al equipo de problemas de estado.' },
  mist: { icon: 'fog', name: 'Neblina', start: (team) => `Una neblina cubre al equipo de ${team}.`, end: (team) => `Se disipa la neblina del equipo de ${team}.`, desc: 'Impide que el rival baje las características del equipo.' },
  luckychant: { icon: 'clover', name: 'Conjuro', start: (team) => `Un conjuro protege al equipo de ${team} de los golpes críticos.`, end: (team) => `Termina el conjuro del equipo de ${team}.`, desc: 'El rival no puede asestar golpes críticos al equipo.' },
  quickguard: { icon: 'bolt', name: 'Anticipo', start: (team) => `El equipo de ${team} se protege de los ataques con prioridad.` },
  wideguard: { icon: 'wall', name: 'Vasta Guardia', start: (team) => `El equipo de ${team} se protege de los ataques en área.` },
  craftyshield: { icon: 'shield', name: 'Truco Defensa', start: (team) => `El equipo de ${team} se protege de los movimientos de estado.` },
  wish: { icon: 'star', name: 'Deseo', start: (_team, event) => `${event.name} pide un deseo.` },
};

export const HURT: Record<string, string> = {
  leechseed: ' por las drenadoras',
  brn: ' por la quemadura',
  psn: ' por el veneno',
  tox: ' por el veneno',
  sand: ' por la tormenta de arena',
  hail: ' por el granizo',
  recoil: ' por el retroceso',
  ooze: ' por el lodo líquido',
  bound: ' por estar apresado',
  saltcure: ' por la salazón',
  crash: ' al estrellarse',
  cost: ' para potenciarse',
  stealthrock: ' por las rocas puntiagudas',
  spikes: ' por las púas',
  curse: ' por la maldición',
  nightmare: ' por la pesadilla',
  future: ' por el ataque anticipado',
  painsplit: ' al compartir el dolor',
  spikyshield: ' al chocar con el escudo de púas',
  ability: '',
};

export const VOLATILE: Record<string, (event: BattleEventOf<'volatile'>) => string> = {
  confusion: () => 'queda confuso.',
  attract: () => 'se enamora.',
  disable: (event) => `no puede usar ${event.move}.`,
  perish: () => 'oye el canto mortal: caerá en 3 turnos.',
  charge: () => 'se carga de electricidad.',
  leechseed: () => 'queda sembrado con drenadoras.',
  bound: (event) => `queda apresado por ${event.move}.`,
  trapped: () => 'ya no puede huir.',
  saltcure: () => 'queda en salazón.',
  tarshot: () => 'queda cubierto de alquitrán: el Fuego le hace más daño.',
  syrupbomb: () => 'queda cubierto de caramelo pegajoso.',
  throatchop: () => 'queda con la garganta lastimada.',
  smackdown: () => 'cae al suelo.',
  substitute: () => 'crea un sustituto.',
  taunt: () => 'cae en la provocación.',
  encore: (event) => `tendrá que repetir ${event.move}.`,
  torment: () => 'queda atormentado.',
  healblock: () => 'ya no puede curarse.',
  yawn: () => 'empieza a tener sueño.',
  nightmare: () => 'tiene pesadillas.',
  curse: () => 'queda maldito.',
  focusenergy: () => 'se concentra al máximo.',
  laserfocus: () => 'afina la concentración.',
  lockon: () => 'fija al rival en la mira.',
  magnetrise: () => 'levita gracias al magnetismo.',
  telekinesis: () => 'flota por telequinesis.',
  ingrain: () => 'echa raíces.',
  aquaring: () => 'se rodea de un velo de agua.',
  foresight: () => 'queda identificado.',
  miracleeye: () => 'queda identificado.',
  stockpile: (event) => `reserva energía (${event.count}).`,
  octolock: () => 'queda atrapado por el pulpo.',
  electrify: () => 'queda electrificado.',
  gastroacid: () => 'pierde el efecto de su habilidad.',
  destinybond: () => 'intenta llevarse al rival consigo.',
  grudge: () => 'guarda rencor.',
  snatch: () => 'espera para robar un movimiento.',
  magiccoat: () => 'se cubre con una capa mágica.',
  quash: () => 'tendrá que actuar último.',
  afteryou: () => 'actuará justo después.',
  helpinghand: () => 'recibe una mano amiga: su próximo ataque pega más fuerte.',
  followme: () => 'se vuelve el centro de atención.',
  ragepowder: () => 'esparce un polvo que atrae todos los ataques.',
  dragoncheer: () => 'se anima: sus golpes críticos serán más probables.',
  uproar: () => 'arma un alboroto.',
  bide: () => 'empieza a aguantar.',
  imprison: () => 'sella los movimientos que comparte con el rival.',
};

export const VOLATILE_END: Record<string, (event: BattleEventOf<'volatileEnd'>) => string> = {
  disable: (event) => `vuelve a poder usar ${event.move}.`,
  bound: (event) => `se libera de ${event.move}.`,
  confusion: () => 'ya no está confuso.',
  substitute: () => 'pierde su sustituto.',
  taunt: () => 'ya no está provocado.',
  encore: () => 'ya no tiene que repetir el movimiento.',
  healblock: () => 'puede volver a curarse.',
  throatchop: () => 'puede volver a usar movimientos de sonido.',
  syrupbomb: () => 'se libra del caramelo.',
  telekinesis: () => 'deja de flotar.',
  magnetrise: () => 'deja de levitar.',
  airborne: () => 'cae al suelo por la gravedad.',
  uproar: () => 'se calma.',
  stockpile: () => 'gasta su energía reservada.',
};

export const HIDDEN_HUD_VOLATILES = new Set(['flashFire', 'disabled', 'slowStart', 'smackdown', 'noRetreat', 'foresight', 'miracleeye', 'focusenergy', 'gastroacid', 'imprison']);

export const FOCUS_TEXT: Record<string, string> = { 'focus-punch': 'se concentra…', 'shell-trap': 'prepara una trampa de caparazón…', 'beak-blast': 'calienta su pico…' };

export const ABILITY_NOTE: Record<string, (event: BattleEventOf<'ability'>) => string> = {
  noDrop: () => 'evita que le bajen las características.',
  bounce: () => 'devuelve el movimiento.',
  endure: () => 'aguanta el golpe.',
  weatherOff: () => 'anula los efectos del clima.',
  pressure: () => 'ejerce presión.',
  moldBreaker: () => 'rompe moldes.',
  turboblaze: () => 'desprende un aura llameante.',
  teravolt: () => 'desprende un aura chisporroteante.',
  loafing: () => 'está holgazaneando.',
  shudder: () => 'se estremece: el rival tiene un ataque peligroso.',
  forewarn: (event) => `prevé ${event.move}.`,
  trace: (event) => `copia ${event.copied}.`,
  slowStart: () => 'no logra ponerse en marcha.',
  slowStartEnd: () => 'por fin se pone en marcha.',
  darkAura: () => 'irradia un aura oscura.',
  fairyAura: () => 'irradia un aura feérica.',
  auraBreak: () => 'invierte las auras.',
  neutralizingGas: () => 'llena el campo de gas reactivo.',
  comatose: () => 'está en coma.',
  ruin: () => 'debilita a quienes lo rodean.',
  asOne: () => 'tiene dos habilidades a la vez.',
  disguise: () => 'su disfraz recibe el golpe.',
  illusionBroken: () => 'su ilusión se desvanece.',
  iceFaceBroken: () => 'su cara de hielo se rompe.',
  iceFaceRestored: () => 'recupera su cara de hielo.',
  gulpArrokuda: () => 'atrapa una presa.',
  gulpPikachu: () => 'atrapa una presa.',
  gulpSpit: () => 'escupe su presa.',
  formZen: () => 'entra en Modo Daruma.',
  formStandard: () => 'vuelve a su forma normal.',
  formBlade: () => 'cambia a forma filo.',
  formShield: () => 'cambia a forma escudo.',
  formSchool: () => 'forma un banco.',
  formSolo: () => 'deshace el banco.',
  formCore: () => 'pierde su coraza.',
  formMeteor: () => 'recupera su coraza.',
  formComplete: () => 'alcanza su forma completa.',
  formHero: () => 'se transforma en héroe.',
  formTerastal: () => 'adopta su forma teracristal.',
  formHangry: () => 'le entra el hambre.',
  formFullBelly: () => 'queda satisfecho.',
  paradox: (event) => `potencia su ${STAT[event.stat as BoostKey]?.[1] ?? 'fuerza'}.`,
};

export const WHY: Record<string, string> = {
  priority: 'golpe rápido, va primero',
  speed: 'es más veloz, ataca primero',
  tie: 'misma velocidad, le tocó primero',
};
