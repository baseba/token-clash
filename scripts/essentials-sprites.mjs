import { Buffer } from 'node:buffer';
import { FEMALE_SUFFIX } from '../shared/creature.js';
import { UPSTREAM } from '../shared/upstream.js';
import { fetchRetry, fetchUpstream, firstExisting, mapLimit, resolveVariants } from './upstream-files.js';

export const ESSENTIALS_POKEMON_DIR = 'Graphics/Pokemon/';
const SPECIES_FILES = ['PBS/pokemon.txt', 'PBS/pokemon_base_Gen_9_Pack.txt'];
const METRICS_FILES = ['PBS/pokemon_metrics.txt', 'PBS/pokemon_metrics_Gen_9_Pack.txt', 'PBS/pokemon_metrics_forms.txt'];
const VARIANT_DIRS = { front: 'Front', frontShiny: 'Front shiny', back: 'Back', backShiny: 'Back shiny' };
const DEFAULT_SPEED = 2;
const FRAME_DELAY_MS = 90;
const MIN_FRAME_DELAY_MS = 90;

export const FORM_FILES = {
  'darmanitan-zen': 'DARMANITAN_1',
  'aegislash-blade': 'AEGISLASH_1',
  'wishiwashi-school': 'WISHIWASHI_1',
  'zygarde-complete': 'ZYGARDE_2',
  'mimikyu-busted': 'MIMIKYU_1',
  'eiscue-noice': 'EISCUE_1',
  'palafin-hero': 'PALAFIN_1',
  'terapagos-terastal': 'TERAPAGOS_1',
  'cramorant-gulping': 'CRAMORANT_1',
  'cramorant-gorging': 'CRAMORANT_2',
  'morpeko-hangry': 'MORPEKO_1',
  'cherrim-sunshine': 'CHERRIM_1',
  'castform-sunny': 'CASTFORM_1',
  'castform-rainy': 'CASTFORM_2',
  'castform-snowy': 'CASTFORM_3',
  'minior-red': 'MINIOR_7',
  'minior-orange': 'MINIOR_8',
  'minior-yellow': 'MINIOR_9',
  'minior-green': 'MINIOR_10',
  'minior-blue': 'MINIOR_11',
  'minior-indigo': 'MINIOR_12',
  'minior-violet': 'MINIOR_13',
  'rattata-alola': 'RATTATA_1',
  'raticate-alola': 'RATICATE_1',
  'raichu-alola': 'RAICHU_1',
  'sandshrew-alola': 'SANDSHREW_1',
  'sandslash-alola': 'SANDSLASH_1',
  'vulpix-alola': 'VULPIX_1',
  'ninetales-alola': 'NINETALES_1',
  'diglett-alola': 'DIGLETT_1',
  'dugtrio-alola': 'DUGTRIO_1',
  'meowth-alola': 'MEOWTH_1',
  'persian-alola': 'PERSIAN_1',
  'geodude-alola': 'GEODUDE_1',
  'graveler-alola': 'GRAVELER_1',
  'golem-alola': 'GOLEM_1',
  'grimer-alola': 'GRIMER_1',
  'muk-alola': 'MUK_1',
  'exeggutor-alola': 'EXEGGUTOR_1',
  'marowak-alola': 'MAROWAK_1',
  'meowth-galar': 'MEOWTH_2',
  'ponyta-galar': 'PONYTA_1',
  'rapidash-galar': 'RAPIDASH_1',
  'slowpoke-galar': 'SLOWPOKE_1',
  'slowbro-galar': 'SLOWBRO_1',
  'farfetchd-galar': 'FARFETCHD_1',
  'weezing-galar': 'WEEZING_1',
  'mr-mime-galar': 'MRMIME_1',
  'articuno-galar': 'ARTICUNO_1',
  'zapdos-galar': 'ZAPDOS_1',
  'moltres-galar': 'MOLTRES_1',
  'slowking-galar': 'SLOWKING_1',
  'corsola-galar': 'CORSOLA_1',
  'zigzagoon-galar': 'ZIGZAGOON_1',
  'linoone-galar': 'LINOONE_1',
  'darumaka-galar': 'DARUMAKA_2',
  'darmanitan-galar-standard': 'DARMANITAN_2',
  'yamask-galar': 'YAMASK_1',
  'stunfisk-galar': 'STUNFISK_1',
  'growlithe-hisui': 'GROWLITHE_1',
  'arcanine-hisui': 'ARCANINE_1',
  'voltorb-hisui': 'VOLTORB_1',
  'electrode-hisui': 'ELECTRODE_1',
  'typhlosion-hisui': 'TYPHLOSION_1',
  'qwilfish-hisui': 'QWILFISH_1',
  'sneasel-hisui': 'SNEASEL_1',
  'samurott-hisui': 'SAMUROTT_1',
  'lilligant-hisui': 'LILLIGANT_1',
  'zorua-hisui': 'ZORUA_1',
  'zoroark-hisui': 'ZOROARK_1',
  'braviary-hisui': 'BRAVIARY_1',
  'sliggoo-hisui': 'SLIGGOO_1',
  'goodra-hisui': 'GOODRA_1',
  'avalugg-hisui': 'AVALUGG_1',
  'decidueye-hisui': 'DECIDUEYE_1',
  'basculin-white-striped': 'BASCULIN_2',
  'tauros-paldea-combat-breed': 'TAUROS_1',
  'tauros-paldea-blaze-breed': 'TAUROS_2',
  'tauros-paldea-aqua-breed': 'TAUROS_3',
  'wooper-paldea': 'WOOPER_1',
  'vivillon-continental': 'VIVILLON_1',
  'vivillon-elegant': 'VIVILLON_2',
  'vivillon-garden': 'VIVILLON_3',
  'vivillon-high-plains': 'VIVILLON_4',
  'vivillon-icy-snow': 'VIVILLON_5',
  'vivillon-jungle': 'VIVILLON_6',
  'vivillon-marine': 'VIVILLON_7',
  'vivillon-meadow': 'VIVILLON_8',
  'vivillon-modern': 'VIVILLON_9',
  'vivillon-monsoon': 'VIVILLON_10',
  'vivillon-ocean': 'VIVILLON_11',
  'vivillon-polar': 'VIVILLON_12',
  'vivillon-river': 'VIVILLON_13',
  'vivillon-sandstorm': 'VIVILLON_14',
  'vivillon-savanna': 'VIVILLON_15',
  'vivillon-sun': 'VIVILLON_16',
  'vivillon-tundra': 'VIVILLON_17',
  'vivillon-fancy': 'VIVILLON_18',
  'vivillon-poke-ball': 'VIVILLON_19',
  'flabebe-yellow': 'FLABEBE_1',
  'flabebe-orange': 'FLABEBE_2',
  'flabebe-blue': 'FLABEBE_3',
  'flabebe-white': 'FLABEBE_4',
  'floette-yellow': 'FLOETTE_1',
  'floette-orange': 'FLOETTE_2',
  'floette-blue': 'FLOETTE_3',
  'floette-white': 'FLOETTE_4',
  'florges-yellow': 'FLORGES_1',
  'florges-orange': 'FLORGES_2',
  'florges-blue': 'FLORGES_3',
  'florges-white': 'FLORGES_4',
  'furfrou-heart': 'FURFROU_1',
  'furfrou-star': 'FURFROU_2',
  'furfrou-diamond': 'FURFROU_3',
  'furfrou-debutante': 'FURFROU_4',
  'furfrou-matron': 'FURFROU_5',
  'furfrou-dandy': 'FURFROU_6',
  'furfrou-la-reine': 'FURFROU_7',
  'furfrou-kabuki': 'FURFROU_8',
  'furfrou-pharaoh': 'FURFROU_9',
  'magearna-original': 'MAGEARNA_1',
  'sinistea-antique': 'SINISTEA_1',
  'polteageist-antique': 'POLTEAGEIST_1',
  'alcremie-ruby-cream-strawberry-sweet': 'ALCREMIE_7',
  'alcremie-matcha-cream-strawberry-sweet': 'ALCREMIE_14',
  'alcremie-mint-cream-strawberry-sweet': 'ALCREMIE_21',
  'alcremie-lemon-cream-strawberry-sweet': 'ALCREMIE_28',
  'alcremie-salted-cream-strawberry-sweet': 'ALCREMIE_35',
  'alcremie-ruby-swirl-strawberry-sweet': 'ALCREMIE_42',
  'alcremie-caramel-swirl-strawberry-sweet': 'ALCREMIE_49',
  'alcremie-rainbow-swirl-strawberry-sweet': 'ALCREMIE_56',
  'zarude-dada': 'ZARUDE_1',
  'maushold-family-of-three': 'MAUSHOLD_1',
  'squawkabilly-blue-plumage': 'SQUAWKABILLY_1',
  'tatsugiri-droopy': 'TATSUGIRI_1',
  'tatsugiri-stretchy': 'TATSUGIRI_2',
  'dudunsparce-three-segment': 'DUDUNSPARCE_1',
  'poltchageist-artisan': 'POLTCHAGEIST_1',
  'sinistcha-masterpiece': 'SINISTCHA_1',
  'silvally-fighting': 'SILVALLY_1',
  'silvally-flying': 'SILVALLY_2',
  'silvally-poison': 'SILVALLY_3',
  'silvally-ground': 'SILVALLY_4',
  'silvally-rock': 'SILVALLY_5',
  'silvally-bug': 'SILVALLY_6',
  'silvally-ghost': 'SILVALLY_7',
  'silvally-steel': 'SILVALLY_8',
  'silvally-fire': 'SILVALLY_10',
  'silvally-water': 'SILVALLY_11',
  'silvally-grass': 'SILVALLY_12',
  'silvally-electric': 'SILVALLY_13',
  'silvally-psychic': 'SILVALLY_14',
  'silvally-ice': 'SILVALLY_15',
  'silvally-dragon': 'SILVALLY_16',
  'silvally-dark': 'SILVALLY_17',
  'silvally-fairy': 'SILVALLY_18',
  'dialga-origin': 'DIALGA_1',
  'palkia-origin': 'PALKIA_1',
  'zygarde-10': 'ZYGARDE_1',
  'zygarde-10-power-construct': 'ZYGARDE_1',
  'zygarde-50-power-construct': 'ZYGARDE',
  'hoopa-unbound': 'HOOPA_1',
  'necrozma-dusk': 'NECROZMA_1',
  'necrozma-dawn': 'NECROZMA_2',
  'urshifu-rapid-strike': 'URSHIFU_1',
  'calyrex-ice': 'CALYREX_1',
  'calyrex-shadow': 'CALYREX_2',
  'enamorus-therian': 'ENAMORUS_1',
  'ogerpon-wellspring-mask': 'OGERPON_1',
  'ogerpon-hearthflame-mask': 'OGERPON_2',
  'ogerpon-cornerstone-mask': 'OGERPON_3',
  'oricorio-pom-pom': 'ORICORIO_1',
  'oricorio-pau': 'ORICORIO_2',
  'oricorio-sensu': 'ORICORIO_3',
  'lycanroc-midnight': 'LYCANROC_1',
  'lycanroc-dusk': 'LYCANROC_2',
  'rockruff-own-tempo': 'ROCKRUFF',
  'pumpkaboo-small': 'PUMPKABOO',
  'pumpkaboo-large': 'PUMPKABOO_2',
  'pumpkaboo-super': 'PUMPKABOO_3',
  'gourgeist-small': 'GOURGEIST',
  'gourgeist-large': 'GOURGEIST_2',
  'gourgeist-super': 'GOURGEIST_3',
  'toxtricity-low-key': 'TOXTRICITY_1',
  'ursaluna-bloodmoon': 'URSALUNA_1',
  'squawkabilly-yellow-plumage': 'SQUAWKABILLY_2',
  'squawkabilly-white-plumage': 'SQUAWKABILLY_3',
  'gimmighoul-roaming': 'GIMMIGHOUL_1',
  'floette-eternal': 'FLOETTE_5',
  'meowstic-female': 'MEOWSTIC_1',
  'indeedee-female': 'INDEEDEE_1',
  'basculegion-female': 'BASCULEGION_1',
  'oinkologne-female': 'OINKOLOGNE_1',
  'eevee-starter': 'EEVEE',
  'greninja-battle-bond': 'GRENINJA',
  'eternatus-eternamax': 'ETERNATUS_1',
};

const FEMALE_FORM_FILES = { MEOWSTIC: 'MEOWSTIC_1', INDEEDEE: 'INDEEDEE_1', OINKOLOGNE: 'OINKOLOGNE_1' };

const SECTION = /^\[([^\]]+)\]\s*$/gm;

export function speciesIdsByDex(speciesTexts) {
  return speciesTexts.flatMap((text) => [...text.matchAll(SECTION)].map((match) => match[1]));
}

export function animationSpeeds(metricsTexts) {
  const speeds = new Map();
  for (const text of metricsTexts) {
    const headers = [...text.matchAll(SECTION)];
    headers.forEach((header, i) => {
      const body = text.slice(header.index, headers[i + 1]?.index ?? text.length);
      const speed = /^AnimationSpeed\s*=\s*(\d+)(?:\s*,\s*(\d+))?/m.exec(body);
      if (!speed) return;
      const back = Number(speed[1]);
      speeds.set(header[1].replace(',', '_'), { back, front: speed[2] === undefined ? back : Number(speed[2]) });
    });
  }
  return speeds;
}

export const frameDelay = (speed) => (speed > 0 ? Math.max(MIN_FRAME_DELAY_MS, Math.round((speed / 2) * FRAME_DELAY_MS)) : 0);

export function essentialsFileId(slug, speciesIds) {
  if (FORM_FILES[slug]) return FORM_FILES[slug];
  if (slug.endsWith(FEMALE_SUFFIX)) {
    const male = essentialsFileId(slug.slice(0, -FEMALE_SUFFIX.length), speciesIds);
    return male && (FEMALE_FORM_FILES[male] ?? `${male}_female`);
  }
  return /^\d+$/.test(slug) ? speciesIds[Number(slug) - 1] ?? null : null;
}

export function delaysOf(fileId, speeds) {
  const speed = speeds.get(fileId) ?? speeds.get(fileId.replace(/_(\d+|female)$/, '')) ?? { front: DEFAULT_SPEED, back: DEFAULT_SPEED };
  return [frameDelay(speed.front), frameDelay(speed.back)];
}

const candidatesOf = (fileId) => Object.fromEntries(Object.entries(VARIANT_DIRS).map(([variant, dir]) => [variant, [`${ESSENTIALS_POKEMON_DIR}${dir}/${fileId}.png`, `${ESSENTIALS_POKEMON_DIR}${dir}/${fileId}.PNG`]]));

export const isStillStrip = ({ width, height }) => width <= height;

async function stripSize(file) {
  const response = await fetchUpstream(UPSTREAM.essentials, ESSENTIALS_POKEMON_DIR + file, { headers: { range: 'bytes=0-23' } });
  if (!response.ok) throw new Error(`${response.status} ${file}`);
  const header = Buffer.from(await response.arrayBuffer());
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
}

export const SHOWDOWN_SPRITES = 'https://play.pokemonshowdown.com/sprites/';
const SHOWDOWN_DIRS = ['gen5ani', 'gen5ani-shiny', 'gen5ani-back', 'gen5ani-back-shiny'];

export const showdownCandidates = (fileId) => SHOWDOWN_DIRS.map((dir) => `${SHOWDOWN_SPRITES}${dir}/${fileId.toLowerCase()}.gif`);

export async function withShowdownStills(manifest, log) {
  await mapLimit(Object.keys(manifest), async (slug) => {
    const entry = manifest[slug];
    const fileId = /\/([A-Za-z0-9]+)\.(png|PNG)$/.exec(entry.files[0])?.[1];
    if (!fileId || !isStillStrip(await stripSize(entry.files[0]))) return;
    const found = await Promise.all(showdownCandidates(fileId).map(async (url) => ((await fetchRetry(url, { method: 'HEAD' })).ok ? url : null)));
    if (!found[0]) return;
    entry.showdown = found;
    log(`  ${slug}: la tira de Essentials viene quieta; ${found.filter(Boolean).length} de sus 4 sprites salen del gen5ani de Showdown.`);
  });
  return manifest;
}

async function upstreamText(path) {
  const response = await fetchUpstream(UPSTREAM.essentials, path);
  if (!response.ok) throw new Error(`${response.status} ${path}`);
  return (await response.text()).replace(/^\uFEFF/, '');
}

export async function essentialsManifest(slugs) {
  const speciesIds = speciesIdsByDex(await Promise.all(SPECIES_FILES.map(upstreamText)));
  const speeds = animationSpeeds(await Promise.all(METRICS_FILES.map(upstreamText)));
  const firstOf = (paths) => firstExisting(UPSTREAM.essentials, paths);
  const resolved = new Map();
  await mapLimit(slugs, async (slug) => {
    const fileId = essentialsFileId(slug, speciesIds);
    if (!fileId) return;
    const paths = await resolveVariants(candidatesOf(fileId), firstOf);
    if (paths) resolved.set(slug, { files: paths.map((path) => path.slice(ESSENTIALS_POKEMON_DIR.length)), delays: delaysOf(fileId, speeds) });
  });
  return Object.fromEntries(slugs.filter((slug) => resolved.has(slug)).map((slug) => [slug, resolved.get(slug)]));
}
