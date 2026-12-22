#!/usr/bin/env node

import { fileURLToPath } from 'node:url';
import { API, fetchMoves, get, learnableMoves, learnsets, mapLimit, readCatalog, readMovedex, SHOWDOWN_MOVES, statLine, typesOf, writeCatalog, writeMovedex } from './pokeapi-common.mjs';

const REGION_NAMES = { alola: 'Alola', galar: 'Galar', hisui: 'Hisui', paldea: 'Paldea' };

export const SPECIES_FORMS = [
  { name: 'rattata-alola', region: 'alola' },
  { name: 'raticate-alola', region: 'alola', from: 'rattata-alola', at: 20 },
  { name: 'raichu-alola', region: 'alola', from: 25 },
  { name: 'sandshrew-alola', region: 'alola' },
  { name: 'sandslash-alola', region: 'alola', from: 'sandshrew-alola' },
  { name: 'vulpix-alola', region: 'alola' },
  { name: 'ninetales-alola', region: 'alola', from: 'vulpix-alola' },
  { name: 'diglett-alola', region: 'alola' },
  { name: 'dugtrio-alola', region: 'alola', from: 'diglett-alola', at: 26 },
  { name: 'meowth-alola', region: 'alola' },
  { name: 'persian-alola', region: 'alola', from: 'meowth-alola' },
  { name: 'geodude-alola', region: 'alola' },
  { name: 'graveler-alola', region: 'alola', from: 'geodude-alola', at: 25 },
  { name: 'golem-alola', region: 'alola', from: 'graveler-alola' },
  { name: 'grimer-alola', region: 'alola' },
  { name: 'muk-alola', region: 'alola', from: 'grimer-alola', at: 38 },
  { name: 'exeggutor-alola', region: 'alola', from: 102 },
  { name: 'marowak-alola', region: 'alola', from: 104, at: 28 },
  { name: 'meowth-galar', region: 'galar' },
  { name: 'ponyta-galar', region: 'galar' },
  { name: 'rapidash-galar', region: 'galar', from: 'ponyta-galar', at: 40 },
  { name: 'slowpoke-galar', region: 'galar' },
  { name: 'slowbro-galar', region: 'galar', from: 'slowpoke-galar' },
  { name: 'slowking-galar', region: 'galar', from: 'slowpoke-galar' },
  { name: 'farfetchd-galar', region: 'galar' },
  { name: 'weezing-galar', region: 'galar', from: 109, at: 35 },
  { name: 'mr-mime-galar', region: 'galar', from: 439 },
  { name: 'articuno-galar', region: 'galar' },
  { name: 'zapdos-galar', region: 'galar' },
  { name: 'moltres-galar', region: 'galar' },
  { name: 'corsola-galar', region: 'galar' },
  { name: 'zigzagoon-galar', region: 'galar' },
  { name: 'linoone-galar', region: 'galar', from: 'zigzagoon-galar', at: 20 },
  { name: 'darumaka-galar', region: 'galar' },
  { name: 'darmanitan-galar-standard', region: 'galar', from: 'darumaka-galar' },
  { name: 'yamask-galar', region: 'galar' },
  { name: 'stunfisk-galar', region: 'galar' },
  { name: 'growlithe-hisui', region: 'hisui' },
  { name: 'arcanine-hisui', region: 'hisui', from: 'growlithe-hisui' },
  { name: 'voltorb-hisui', region: 'hisui' },
  { name: 'electrode-hisui', region: 'hisui', from: 'voltorb-hisui' },
  { name: 'typhlosion-hisui', region: 'hisui', from: 156, at: 36 },
  { name: 'qwilfish-hisui', region: 'hisui' },
  { name: 'sneasel-hisui', region: 'hisui' },
  { name: 'samurott-hisui', region: 'hisui', from: 502, at: 36 },
  { name: 'lilligant-hisui', region: 'hisui', from: 548 },
  { name: 'zorua-hisui', region: 'hisui' },
  { name: 'zoroark-hisui', region: 'hisui', from: 'zorua-hisui', at: 30 },
  { name: 'braviary-hisui', region: 'hisui', from: 627, at: 54 },
  { name: 'sliggoo-hisui', region: 'hisui', from: 704, at: 40 },
  { name: 'goodra-hisui', region: 'hisui', from: 'sliggoo-hisui', at: 50 },
  { name: 'avalugg-hisui', region: 'hisui', from: 712, at: 37 },
  { name: 'decidueye-hisui', region: 'hisui', from: 723, at: 36 },
  { name: 'basculin-white-striped', region: 'hisui', form: 'white-striped', title: 'Basculin Raya Blanca' },
  { name: 'tauros-paldea-combat-breed', region: 'paldea', form: 'paldea-combat-breed', title: 'Tauros de Paldea (Combatiente)' },
  { name: 'tauros-paldea-blaze-breed', region: 'paldea', form: 'paldea-blaze-breed', title: 'Tauros de Paldea (Ardiente)' },
  { name: 'tauros-paldea-aqua-breed', region: 'paldea', form: 'paldea-aqua-breed', title: 'Tauros de Paldea (Acuático)' },
  { name: 'wooper-paldea', region: 'paldea' },
  { name: 'deoxys-attack', form: 'attack', title: 'Deoxys Ataque' },
  { name: 'deoxys-defense', form: 'defense', title: 'Deoxys Defensa' },
  { name: 'deoxys-speed', form: 'speed', title: 'Deoxys Velocidad' },
  { name: 'wormadam-sandy', from: 412, at: 20, form: 'sandy', title: 'Wormadam Tronco Arena' },
  { name: 'wormadam-trash', from: 412, at: 20, form: 'trash', title: 'Wormadam Tronco Basura' },
  { name: 'shaymin-sky', form: 'sky', title: 'Shaymin Forma Cielo' },
  { name: 'giratina-origin', form: 'origin', title: 'Giratina Forma Origen' },
  { name: 'rotom-heat', form: 'heat', title: 'Rotom Calor' },
  { name: 'rotom-wash', form: 'wash', title: 'Rotom Lavado' },
  { name: 'rotom-frost', form: 'frost', title: 'Rotom Frío' },
  { name: 'rotom-fan', form: 'fan', title: 'Rotom Ventilador' },
  { name: 'rotom-mow', form: 'mow', title: 'Rotom Corte' },
  { name: 'basculin-blue-striped', form: 'blue-striped', title: 'Basculin Raya Azul' },
  { name: 'tornadus-therian', form: 'therian', title: 'Tornadus Forma Tótem' },
  { name: 'thundurus-therian', form: 'therian', title: 'Thundurus Forma Tótem' },
  { name: 'landorus-therian', form: 'therian', title: 'Landorus Forma Tótem' },
  { name: 'kyurem-black', form: 'black', title: 'Kyurem Negro' },
  { name: 'kyurem-white', form: 'white', title: 'Kyurem Blanco' },
  { name: 'castform-sunny', form: 'sunny', title: 'Castform Sol' },
  { name: 'castform-rainy', form: 'rainy', title: 'Castform Lluvia' },
  { name: 'castform-snowy', form: 'snowy', title: 'Castform Nieve' },
  { name: 'darmanitan-zen', from: 554, at: 35, form: 'zen', title: 'Darmanitan Modo Daruma' },
  { name: 'meloetta-pirouette', form: 'pirouette', title: 'Meloetta Forma Danza' },
  { name: 'dialga-origin', form: 'origin', title: 'Dialga Forma Origen' },
  { name: 'palkia-origin', form: 'origin', title: 'Palkia Forma Origen' },
  { name: 'zygarde-10', form: '10', title: 'Zygarde al 10 %' },
  { name: 'zygarde-10-power-construct', form: '10-power-construct', title: 'Zygarde al 10 % (Agrupamiento)' },
  { name: 'zygarde-50-power-construct', form: '50-power-construct', title: 'Zygarde al 50 % (Agrupamiento)' },
  { name: 'hoopa-unbound', form: 'unbound', title: 'Hoopa Desatado' },
  { name: 'necrozma-dusk', form: 'dusk', title: 'Necrozma Melena Crepuscular' },
  { name: 'necrozma-dawn', form: 'dawn', title: 'Necrozma Alas del Alba' },
  { name: 'urshifu-rapid-strike', from: 891, form: 'rapid-strike', title: 'Urshifu Estilo Fluido' },
  { name: 'calyrex-ice', form: 'ice', title: 'Calyrex Jinete Glacial' },
  { name: 'calyrex-shadow', form: 'shadow', title: 'Calyrex Jinete Espectral' },
  { name: 'enamorus-therian', form: 'therian', title: 'Enamorus Forma Tótem' },
  { name: 'ogerpon-wellspring-mask', form: 'wellspring-mask', title: 'Ogerpon Máscara Fuente' },
  { name: 'ogerpon-hearthflame-mask', form: 'hearthflame-mask', title: 'Ogerpon Máscara Horno' },
  { name: 'ogerpon-cornerstone-mask', form: 'cornerstone-mask', title: 'Ogerpon Máscara Cimiento' },
  { name: 'oricorio-pom-pom', form: 'pom-pom', title: 'Oricorio Estilo Animado' },
  { name: 'oricorio-pau', form: 'pau', title: 'Oricorio Estilo Plácido' },
  { name: 'oricorio-sensu', form: 'sensu', title: 'Oricorio Estilo Refinado' },
  { name: 'lycanroc-midnight', from: 744, at: 25, form: 'midnight', title: 'Lycanroc Forma Nocturna' },
  { name: 'rockruff-own-tempo', form: 'own-tempo', title: 'Rockruff Ritmo Propio' },
  { name: 'lycanroc-dusk', from: 'rockruff-own-tempo', at: 25, form: 'dusk', title: 'Lycanroc Forma Crepuscular' },
  { name: 'pumpkaboo-small', form: 'small', title: 'Pumpkaboo Tamaño Pequeño' },
  { name: 'pumpkaboo-large', form: 'large', title: 'Pumpkaboo Tamaño Grande' },
  { name: 'pumpkaboo-super', form: 'super', title: 'Pumpkaboo Tamaño Extragrande' },
  { name: 'gourgeist-small', from: 'pumpkaboo-small', form: 'small', title: 'Gourgeist Tamaño Pequeño' },
  { name: 'gourgeist-large', from: 'pumpkaboo-large', form: 'large', title: 'Gourgeist Tamaño Grande' },
  { name: 'gourgeist-super', from: 'pumpkaboo-super', form: 'super', title: 'Gourgeist Tamaño Extragrande' },
  { name: 'toxtricity-low-key', from: 848, at: 30, form: 'low-key', title: 'Toxtricity Forma Grave' },
  { name: 'ursaluna-bloodmoon', from: 217, form: 'bloodmoon', title: 'Ursaluna Luna Carmesí' },
  { name: 'squawkabilly-yellow-plumage', form: 'yellow-plumage', title: 'Squawkabilly Plumaje Amarillo' },
  { name: 'squawkabilly-white-plumage', form: 'white-plumage', title: 'Squawkabilly Plumaje Blanco' },
  { name: 'gimmighoul-roaming', form: 'roaming', title: 'Gimmighoul Forma Andante' },
  { name: 'floette-eternal', from: 669, at: 19, form: 'eternal', title: 'Floette Flor Eterna' },
  { name: 'meowstic-female', from: 677, at: 25, form: 'female', title: 'Meowstic Hembra' },
  { name: 'indeedee-female', form: 'female', title: 'Indeedee Hembra' },
  { name: 'basculegion-female', from: 'basculin-white-striped', form: 'female', title: 'Basculegion Hembra' },
  { name: 'oinkologne-female', from: 915, at: 18, form: 'female', title: 'Oinkologne Hembra' },
  { name: 'pikachu-starter', from: 172, form: 'starter', title: 'Pikachu Compañero' },
  { name: 'eevee-starter', form: 'starter', title: 'Eevee Compañero' },
  { name: 'greninja-battle-bond', from: 657, at: 36, form: 'battle-bond', title: 'Greninja Fuerte Afecto' },
  { name: 'eternatus-eternamax', form: 'eternamax', title: 'Eternatus Dinamax Infinito' },
];

const EVOLVE_FROM_FORM = {
  862: 'linoone-galar',
  863: 'meowth-galar',
  864: 'corsola-galar',
  865: 'farfetchd-galar',
  866: 'mr-mime-galar',
  867: 'yamask-galar',
  902: 'basculin-white-striped',
  903: 'sneasel-hisui',
  904: 'qwilfish-hisui',
  980: 'wooper-paldea',
};

const speciesIdOf = (mon) => Number(mon.species.url.match(/\/(\d+)\/?$/)[1]);

function placements(fetched, catalog) {
  const parentOf = (name) => {
    const { from } = SPECIES_FORMS.find((form) => form.name === name);
    return typeof from === 'string' ? { variety: from } : from ? { species: from } : null;
  };
  const stageOf = (name) => {
    const parent = parentOf(name);
    if (!parent) return 0;
    return parent.variety ? stageOf(parent.variety) + 1 : (catalog.species[parent.species].stage ?? 0) + 1;
  };
  const childrenOf = (name) => [...SPECIES_FORMS.filter((form) => form.from === name).map((form) => form.name), ...Object.entries(EVOLVE_FROM_FORM).filter(([, from]) => from === name).map(([id]) => Number(id))];
  const below = (name) => Math.max(0, ...childrenOf(name).map((child) => (typeof child === 'number' ? 1 : 1 + below(child))));
  return Object.fromEntries(SPECIES_FORMS.map(({ name }) => [name, { stage: stageOf(name), chainLen: stageOf(name) + 1 + below(name), id: fetched[name].id }]));
}

const ONLY_FEMALE = 8;

function ownLearnsets(moves, { learnset, teachable }) {
  const own = learnsets(moves);
  return own.learnset.length ? own : { learnset, teachable };
}

function formEntry(form, mon, base, placement, idOf) {
  const bySlot = [...mon.abilities].sort((a, b) => a.slot - b.slot);
  const evolvesFrom = typeof form.from === 'string' ? idOf(form.from) : form.from;
  return {
    name: form.title ?? `${base.name} de ${REGION_NAMES[form.region]}`,
    types: typesOf(mon.types),
    stats: statLine(mon),
    abilities: bySlot.filter((a) => !a.is_hidden).map((a) => a.ability.name),
    hiddenAbility: bySlot.find((a) => a.is_hidden)?.ability.name ?? null,
    ...ownLearnsets(mon.moves, base),
    genderRate: form.form === 'female' ? ONLY_FEMALE : base.genderRate,
    weight: mon.weight / 10,
    height: mon.height / 10,
    genus: base.genus ?? null,
    dexEntry: null,
    dex: speciesIdOf(mon),
    form: form.form ?? form.region,
    sprite: mon.forms[0].name,
    ...(evolvesFrom ? { evolvesFrom } : {}),
    stage: placement.stage,
    chainLen: placement.chainLen,
    ...(form.at ? { evolvesAt: form.at } : {}),
  };
}

async function withMissingMoves(entries) {
  const movedex = readMovedex();
  const missing = learnableMoves(entries).filter((moveId) => !movedex[moveId]);
  const showdown = await get(SHOWDOWN_MOVES);
  console.error(`${missing.length} movimientos nuevos de formas de especies.`);
  writeMovedex({ ...movedex, ...(await fetchMoves(missing, showdown)) }, showdown);
}

export async function importSpeciesForms() {
  console.error(`${SPECIES_FORMS.length} formas de especies…`);
  const catalog = readCatalog();
  const fetched = {};
  await mapLimit(SPECIES_FORMS, async ({ name }) => {
    fetched[name] = await get(`${API}/pokemon/${name}`);
    if (!fetched[name]) throw new Error(`PokeAPI no tiene ${name}`);
  });
  const placed = placements(fetched, catalog);
  const idOf = (name) => placed[name].id;
  const entries = SPECIES_FORMS.map((form) => {
    const mon = fetched[form.name];
    return [mon.id, formEntry(form, mon, catalog.species[speciesIdOf(mon)], placed[form.name], idOf)];
  });
  for (const [id, entry] of entries) catalog.species[id] = entry;
  for (const [id, from] of Object.entries(EVOLVE_FROM_FORM)) catalog.species[id] = { ...catalog.species[id], evolvesFrom: idOf(from) };
  await withMissingMoves(entries.map(([, entry]) => entry));
  const { species, forms, ...header } = catalog;
  writeCatalog({ header, species, forms });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  importSpeciesForms().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
