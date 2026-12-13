#!/usr/bin/env node

import { fileURLToPath } from 'node:url';
import { API, fetchMoves, get, learnableMoves, learnsets, mapLimit, readCatalog, readMovedex, SHOWDOWN_MOVES, statLine, typesOf, writeCatalog, writeMovedex } from './pokeapi-common.mjs';

const REGION_NAMES = { alola: 'Alola', galar: 'Galar', hisui: 'Hisui', paldea: 'Paldea' };

export const REGIONAL_FORMS = [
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
];

const EVOLVE_FROM_REGIONAL = {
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
    const { from } = REGIONAL_FORMS.find((form) => form.name === name);
    return typeof from === 'string' ? { variety: from } : from ? { species: from } : null;
  };
  const stageOf = (name) => {
    const parent = parentOf(name);
    if (!parent) return 0;
    return parent.variety ? stageOf(parent.variety) + 1 : (catalog.species[parent.species].stage ?? 0) + 1;
  };
  const childrenOf = (name) => [...REGIONAL_FORMS.filter((form) => form.from === name).map((form) => form.name), ...Object.entries(EVOLVE_FROM_REGIONAL).filter(([, from]) => from === name).map(([id]) => Number(id))];
  const below = (name) => Math.max(0, ...childrenOf(name).map((child) => (typeof child === 'number' ? 1 : 1 + below(child))));
  return Object.fromEntries(REGIONAL_FORMS.map(({ name }) => [name, { stage: stageOf(name), chainLen: stageOf(name) + 1 + below(name), id: fetched[name].id }]));
}

function regionalEntry(form, mon, base, placement, idOf) {
  const bySlot = [...mon.abilities].sort((a, b) => a.slot - b.slot);
  const evolvesFrom = typeof form.from === 'string' ? idOf(form.from) : form.from;
  return {
    name: form.title ?? `${base.name} de ${REGION_NAMES[form.region]}`,
    types: typesOf(mon.types),
    stats: statLine(mon),
    abilities: bySlot.filter((a) => !a.is_hidden).map((a) => a.ability.name),
    hiddenAbility: bySlot.find((a) => a.is_hidden)?.ability.name ?? null,
    ...learnsets(mon.moves),
    genderRate: base.genderRate,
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
  console.error(`${missing.length} movimientos nuevos de formas regionales.`);
  writeMovedex({ ...movedex, ...(await fetchMoves(missing, showdown)) }, showdown);
}

export async function importRegionalForms() {
  console.error(`${REGIONAL_FORMS.length} formas regionales…`);
  const catalog = readCatalog();
  const fetched = {};
  await mapLimit(REGIONAL_FORMS, async ({ name }) => {
    fetched[name] = await get(`${API}/pokemon/${name}`);
    if (!fetched[name]) throw new Error(`PokeAPI no tiene ${name}`);
  });
  const placed = placements(fetched, catalog);
  const idOf = (name) => placed[name].id;
  const entries = REGIONAL_FORMS.map((form) => {
    const mon = fetched[form.name];
    return [mon.id, regionalEntry(form, mon, catalog.species[speciesIdOf(mon)], placed[form.name], idOf)];
  });
  for (const [id, entry] of entries) catalog.species[id] = entry;
  for (const [id, from] of Object.entries(EVOLVE_FROM_REGIONAL)) catalog.species[id] = { ...catalog.species[id], evolvesFrom: idOf(from) };
  await withMissingMoves(entries.map(([, entry]) => entry));
  const { species, forms, ...header } = catalog;
  writeCatalog({ header, species, forms });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  importRegionalForms().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
