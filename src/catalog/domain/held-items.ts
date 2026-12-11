import { TYPES } from './type-chart.js';

export type ItemTier = 'common' | 'rare' | 'epic';

export interface HeldItemInfo {
  key: string;
  name: string;
  desc: string;
  tier: ItemTier;
  boosts?: string;
  unevolved?: boolean;
}

export const TYPE_BOOST = 1.2;

const booster = (key: string, name: string, type: string): HeldItemInfo => ({
  key,
  name,
  desc: `Los movimientos de tipo ${TYPES[type].label} pegan un 20 % más fuerte.`,
  tier: 'common',
  boosts: type,
});

const LIST: readonly HeldItemInfo[] = [
  booster('charcoal', 'Carbón', 'fire'),
  booster('mystic-water', 'Agua Mística', 'water'),
  booster('miracle-seed', 'Semilla Milagro', 'grass'),
  booster('magnet', 'Imán', 'electric'),
  booster('never-melt-ice', 'Antiderretir', 'ice'),
  booster('black-belt', 'Cinturón Negro', 'fighting'),
  booster('poison-barb', 'Flecha Venenosa', 'poison'),
  booster('soft-sand', 'Arena Fina', 'ground'),
  booster('sharp-beak', 'Pico Afilado', 'flying'),
  booster('twisted-spoon', 'Cuchara Torcida', 'psychic'),
  booster('silver-powder', 'Polvo Plata', 'bug'),
  booster('hard-stone', 'Piedra Dura', 'rock'),
  booster('spell-tag', 'Hechizo', 'ghost'),
  booster('dragon-fang', 'Colmillo Dragón', 'dragon'),
  booster('black-glasses', 'Gafas de Sol', 'dark'),
  booster('metal-coat', 'Revestimiento Metálico', 'steel'),
  booster('silk-scarf', 'Pañuelo Seda', 'normal'),
  { key: 'muscle-band', name: 'Cinta Fuerte', desc: 'Sus ataques físicos pegan un 10 % más fuerte.', tier: 'common' },
  { key: 'wise-glasses', name: 'Gafas Especiales', desc: 'Sus ataques especiales pegan un 10 % más fuerte.', tier: 'common' },
  { key: 'scope-lens', name: 'Periscopio', desc: 'Sube un nivel su probabilidad de golpe crítico.', tier: 'common' },
  { key: 'wide-lens', name: 'Lupa', desc: 'Sus movimientos aciertan un 10 % más.', tier: 'common' },
  { key: 'leftovers', name: 'Restos', desc: 'Recupera 1/16 de sus PS al final de cada turno.', tier: 'rare' },
  { key: 'shell-bell', name: 'Campana Concha', desc: 'Recupera 1/8 del daño que hace con cada ataque.', tier: 'rare' },
  { key: 'sitrus-berry', name: 'Baya Zidra', desc: 'Una vez, cuando sus PS bajan a la mitad, recupera 1/4.', tier: 'rare' },
  { key: 'lum-berry', name: 'Baya Ziuela', desc: 'Una vez, se cura del primer problema de estado que sufra.', tier: 'rare' },
  { key: 'focus-band', name: 'Cinta Focus', desc: 'Un 10 % de las veces aguanta con 1 PS un golpe que lo debilitaría.', tier: 'rare' },
  { key: 'rocky-helmet', name: 'Casco Dentado', desc: 'Quien lo golpea con contacto pierde 1/6 de sus PS.', tier: 'rare' },
  { key: 'eviolite', name: 'Mineral Evolutivo', desc: 'Si aún puede evolucionar, su Defensa y su Defensa Especial suben un 50 %.', tier: 'rare', unevolved: true },
  { key: 'life-orb', name: 'Vidasfera', desc: 'Sus ataques pegan un 30 % más fuerte, pero cada uno le cuesta 1/10 de sus PS.', tier: 'epic' },
  { key: 'expert-belt', name: 'Cinta Experto', desc: 'Sus ataques supereficaces pegan un 20 % más fuerte.', tier: 'epic' },
  { key: 'focus-sash', name: 'Banda Focus', desc: 'Una vez, con los PS llenos, aguanta con 1 PS un golpe que lo debilitaría.', tier: 'epic' },
];

export const HELD_ITEMS: Readonly<Record<string, HeldItemInfo>> = Object.fromEntries(LIST.map((item) => [item.key, item]));
export const isHeldItem = (key: string | null | undefined): key is string => !!key && Object.hasOwn(HELD_ITEMS, key);
export const boosterOf = (type: string): string | null => LIST.find((item) => item.boosts === type)?.key ?? null;
