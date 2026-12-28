import { CATEGORY, STAT_NAME } from '../../../details/format.ts';
import type { StatKey } from '../../../api/mon.ts';
import { types, upstream } from '../../../served.ts';
import { joinNames, type Reward, type RewardTier, type TowerRun } from '../tower.ts';

interface RewardInfo {
  name: (reward: Reward) => string;
  icon: (reward: Reward) => string;
  text: (reward: Reward) => string;
}

export const TIER_LABEL: Record<RewardTier, string> = { common: 'Común', rare: 'Rara', epic: 'Épica' };
export const MOVE_REWARDS = ['tm', 'tutor', 'eggMove', 'powerTm', 'mushroom', 'memory', 'gem', 'supportTm', 'quickClaw', 'teraShard'];
export const PARTY_REWARDS = ['egg', 'goldenEgg', 'feather', 'candy', 'expCandy', 'expShare', 'candyJar'];
export const STAT_CHOICE_REWARDS = ['vitamin', 'feather', 'bottleCap'];
export const EGG_REWARDS = ['egg', 'goldenEgg'];
export const PARTY_CTA: Record<string, string> = { egg: 'Abrir el huevo', goldenEgg: 'Abrir el huevo', feather: 'Usarla en todo el equipo', candy: 'Repartir los caramelos', expCandy: 'Repartir los caramelos', expShare: 'Repartir la experiencia', candyJar: 'Repartir los caramelos' };
const PER_MON_REASONS = ['candy', 'expCandy', 'expShare', 'candyJar', 'vitamin', 'feather', 'machoBrace', 'vitaminBag', 'weights', 'idealMint', 'stone', 'linkingCord', 'bottleCap', 'goldCap', 'commonItem', 'rareItem', 'epicItem'];
const FOR_NAMES = ['capsule', 'patch', 'shinyCharm'];
const VITAMINS: Record<string, string> = { hp: 'hp_up', atk: 'protein', def: 'iron', satk: 'calcium', sdef: 'zinc', spd: 'carbos' };
const WINGS: Record<string, string> = { hp: 'health-wing', atk: 'muscle-wing', def: 'resist-wing', satk: 'genius-wing', sdef: 'clever-wing', spd: 'swift-wing' };
const WING_NAMES: Record<string, string> = { hp: 'Vigor', atk: 'Músculo', def: 'Aguante', satk: 'Intelecto', sdef: 'Mente', spd: 'Ímpetu' };
const NATURE_MINTS: Record<string, string> = { adamant: 'mint_atk', jolly: 'mint_spd', modest: 'mint_spatk', timid: 'mint_spd' };

export const REWARD_VERB: Record<string, string> = {
  tm: 'Enseñársela a',
  tutor: 'Enseñársela a',
  eggMove: 'Enseñárselo a',
  powerTm: 'Enseñársela a',
  mushroom: 'Dársela a',
  memory: 'Enseñársela a',
  gem: 'Enseñársela a',
  supportTm: 'Enseñársela a',
  quickClaw: 'Enseñársela a',
  teraShard: 'Enseñársela a',
  weights: 'Entrenar a',
  idealMint: 'Usarla en',
  machoBrace: 'Dárselo a',
  vitaminBag: 'Dársela a',
  shinyCharm: 'Usarlo en',
  linkingCord: 'Evolucionar a',
  vitamin: 'Dársela a',
  stone: 'Evolucionar a',
  capsule: 'Usarla en',
  patch: 'Usarlo en',
  mint: 'Usarla en',
  bottleCap: 'Usarla en',
  goldCap: 'Usarla en',
  commonItem: 'Equipárselo a',
  rareItem: 'Equipárselo a',
  epicItem: 'Equipárselo a',
};

const statName = (stat: string | undefined): string => STAT_NAME[stat as StatKey] ?? stat ?? '';
const moveName = (reward: Reward): string => reward.moveInfo?.name ?? '';
const moveType = (reward: Reward): string => reward.moveInfo?.type ?? 'normal';
const typeLabel = (reward: Reward): string => types.typeLabel(reward.moveInfo?.type);
const levelsText = (reward: Reward): string => ((reward.levels ?? 0) > 1 ? `${reward.levels} niveles` : '1 nivel');
const KEEPS = 'Todos los que pueden aprenderlo lo suman a su lista, también los que se unan después; lo equipas cuando quieras.';
const heldItem: RewardInfo = {
  name: (reward) => reward.itemInfo?.name ?? 'Objeto',
  icon: (reward) => `pokeapi:${reward.item}`,
  text: (reward) => `${reward.itemInfo?.desc ?? ''} Se equipa: un Pokémon lleva un objeto a la vez.`,
};

export const REWARD_INFO: Record<string, RewardInfo> = {
  candy: { name: (reward) => `Caramelo Raro ×${reward.levels}`, icon: () => 'rare_candy', text: (reward) => `Sube ${reward.levels} niveles a todo tu equipo, sin pasar el tope del piso. Pueden evolucionar y aprender movimientos.` },
  expCandy: { name: (reward) => ((reward.levels ?? 0) > 1 ? `Caramelo Exp. ×${reward.levels}` : 'Caramelo Exp.'), icon: () => 'rarer_candy', text: (reward) => `Sube ${levelsText(reward)} a todos los que estén bajo el tope del piso.` },
  vitamin: {
    name: (reward) => `Vitamina · ${statName(reward.stat)}`,
    icon: (reward) => VITAMINS[reward.stat ?? ''] ?? 'protein',
    text: () => 'Suma 64 EVs al stat que elijas (máximo 252 por stat y 510 en total). Cada 4 EVs es +1 en el stat a nivel 100.',
  },
  tm: { name: (reward) => `MT · ${moveName(reward)}`, icon: (reward) => `tm_${moveType(reward)}`, text: () => KEEPS },
  tutor: { name: (reward) => `Tutor · ${moveName(reward)}`, icon: () => 'elixir', text: () => `Un movimiento de tutor. ${KEEPS}` },
  eggMove: { name: (reward) => `Mov. Huevo · ${moveName(reward)}`, icon: () => 'rare_egg', text: () => `Un movimiento que solo se hereda criando. ${KEEPS}` },
  powerTm: { name: (reward) => `MT Poderosa · ${moveName(reward)}`, icon: (reward) => `tm_${moveType(reward)}`, text: () => `Una de las máquinas más fuertes (poder 90 o más). ${KEEPS}` },
  mushroom: { name: (reward) => `Seta Memoria · ${moveName(reward)}`, icon: () => 'big_mushroom', text: () => `Aprende ya un movimiento que aprendería por nivel en los próximos 10 niveles. ${KEEPS}` },
  memory: { name: (reward) => `Memoria ${typeLabel(reward)} · ${moveName(reward)}`, icon: (reward) => `${moveType(reward)}_memory`, text: () => `Un ataque de otro tipo que el suyo, para cubrir sus debilidades. ${KEEPS}` },
  gem: { name: (reward) => `Gema ${typeLabel(reward)} · ${moveName(reward)}`, icon: (reward) => `${moveType(reward)}_gem`, text: () => `Un ataque ligero (poder 75 o menos) de otro tipo que el suyo. ${KEEPS}` },
  supportTm: { name: (reward) => `MT de Apoyo · ${moveName(reward)}`, icon: (reward) => `tm_${moveType(reward)}`, text: () => `Un movimiento de estado: sube stats, cura, protege o altera al rival. ${KEEPS}` },
  quickClaw: { name: (reward) => `Garra Rápida · ${moveName(reward)}`, icon: () => 'quick_claw', text: () => `Un ataque con prioridad: golpea antes que el rival. ${KEEPS}` },
  teraShard: { name: (reward) => `Teralito ${typeLabel(reward)} · ${moveName(reward)}`, icon: (reward) => `${moveType(reward)}_tera_shard`, text: () => `El ataque más fuerte de su propio tipo (poder 80 o más). ${KEEPS}` },
  weights: { name: () => 'Pesas de Entrenamiento', icon: () => 'muscle_band', text: () => 'Sube 8 puntos cada uno de sus IVs, hasta 31.' },
  idealMint: {
    name: () => 'Menta Ideal',
    icon: (reward) => NATURE_MINTS[Object.values(reward.natures ?? {})[0]] ?? 'mint_atk',
    text: () => 'Le da la mejor naturaleza para sus stats: sube su ataque más fuerte o su Velocidad y baja el ataque que no usa.',
  },
  expShare: { name: (reward) => ((reward.levels ?? 0) > 1 ? `Repartir Exp. ×${reward.levels}` : 'Repartir Exp.'), icon: () => 'exp_share', text: (reward) => `Sube ${levelsText(reward)} a todos los que estén bajo el tope del piso.` },
  candyJar: { name: (reward) => `Tarro de Caramelos ×${reward.levels}`, icon: () => 'candy_jar', text: (reward) => `Sube ${reward.levels} niveles a todos los que estén bajo el tope del piso.` },
  machoBrace: { name: () => 'Brazal Firme', icon: () => 'macho_brace', text: () => 'Suma 32 EVs en cada uno de sus seis stats (máximo 252 por stat y 510 en total).' },
  vitaminBag: { name: () => 'Bolsa de Vitaminas', icon: () => 'berry_pouch', text: () => 'Suma 64 EVs en su ataque más fuerte y 64 en Velocidad.' },
  commonItem: heldItem,
  rareItem: heldItem,
  epicItem: heldItem,
  shinyCharm: { name: () => 'Amuleto Iris', icon: () => 'shiny_charm', text: () => 'Lo vuelve shiny por el resto de la subida. Solo cambia cómo se ve.' },
  linkingCord: { name: () => 'Cordón Unión', icon: () => 'linking_cord', text: () => 'Evoluciona ya a quien evoluciona por nivel y está a 5 niveles o menos de hacerlo.' },
  goldenEgg: { name: () => 'Huevo Dorado', icon: () => 'golden_egg', text: () => 'Trae a un Pokémon más de tu colección para reclutar, al nivel de tu mejor Pokémon.' },
  feather: { name: (reward) => `Pluma ${WING_NAMES[reward.stat ?? ''] ?? ''}`.trim(), icon: (reward) => `pokeapi:${WINGS[reward.stat ?? ''] ?? 'health-wing'}`, text: () => 'Suma 24 EVs del stat que elijas a todo tu equipo.' },
  mint: { name: () => 'Menta', icon: () => 'mint_neutral', text: () => 'Cambia la naturaleza: un stat sube 10 % y otro baja 10 %.' },
  capsule: { name: () => 'Cápsula Habilidad', icon: () => 'ability_capsule', text: () => 'Desbloquea otra habilidad normal de su especie. Luego las alternas entre pisos.' },
  patch: { name: () => 'Parche Habilidad', icon: () => 'ability_charm', text: () => 'Desbloquea la habilidad oculta de su especie.' },
  stone: { name: () => 'Piedra Evolutiva', icon: () => 'dawn_stone', text: () => 'Evoluciona ya a quien evoluciona por piedra, intercambio o amistad, si está a 6 niveles o menos de su nivel justo.' },
  bottleCap: { name: (reward) => `Chapa · ${statName(reward.stat)}`, icon: () => 'pokeapi:bottle-cap', text: () => 'Lleva al máximo (31) el IV del stat que elijas, como el entrenamiento extremo de los juegos.' },
  goldCap: { name: () => 'Chapa Dorada', icon: () => 'pokeapi:gold-bottle-cap', text: () => 'Lleva al máximo (31) sus seis IVs.' },
  egg: { name: () => 'Huevo Suerte', icon: () => 'lucky_egg', text: () => 'Trae a un Pokémon más de tu colección para reclutar.' },
};

const POKEAPI_ITEM = 'pokeapi:';

export const itemURL = (name: string): string =>
  name.startsWith(POKEAPI_ITEM) ? upstream.upstreamURLs(upstream.UPSTREAM.sprites, `sprites/items/${name.slice(POKEAPI_ITEM.length)}.png`)[0] : upstream.upstreamURLs(upstream.UPSTREAM.pokerogue, `images/items/${name}.png`)[0];

export function rewardSummary(run: TowerRun, reward: Reward): string {
  const fits = run.party.filter((mon) => reward.fits.includes(mon.uid));
  const names = fits.map((mon) => mon.name);
  if (MOVE_REWARDS.includes(reward.kind) && reward.moveInfo) {
    const move = reward.moveInfo;
    return `${CATEGORY[move.category]} · ${types.typeLabel(move.type)}${move.power ? ` · Poder ${move.power}` : ''} · ${move.accuracy ? `${move.accuracy} %` : 'siempre acierta'}. Para ${joinNames(names)}`;
  }
  if (PER_MON_REASONS.includes(reward.kind)) return joinNames(fits.map((mon) => `${mon.name} ${reward.reasons?.[mon.uid] ?? ''}`.trim()));
  if (FOR_NAMES.includes(reward.kind)) return `Para ${joinNames(names)}`;
  return REWARD_INFO[reward.kind].text(reward);
}
