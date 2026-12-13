#!/usr/bin/env node

import { writeFileSync } from 'node:fs';
import { syncSprites } from './sprites.mjs';
import { syncCries } from './sync-cries.js';
import { API, cap, fetchMoves, get, idFromUrl, learnableMoves, learnsets, mapLimit, readCatalog, readMovedex, SHOWDOWN_MOVES, spanish, statLine, typesOf, writeCatalog, writeMovedex, writeReaches } from './pokeapi-common.mjs';
import { importRegionalForms } from './import-regional-forms.mjs';

const ABILITIES_OUT = new URL('../src/catalog/data/abilities.json', import.meta.url);

if (process.argv.includes('--reach-only')) {
  writeReaches(Object.keys(readMovedex()), await get(SHOWDOWN_MOVES));
  process.exit(0);
}

if (process.argv.includes('--missing-moves')) {
  const movedex = readMovedex();
  const missing = learnableMoves(readCatalog().species).filter((moveId) => !movedex[moveId]);
  console.error(`${missing.length} movimientos que las especies aprenden y faltan: ${missing.join(', ')}`);
  const showdown = await get(SHOWDOWN_MOVES);
  writeMovedex({ ...movedex, ...(await fetchMoves(missing, showdown)) }, showdown);
  process.exit(0);
}

const DEX_VERSIONS = ['x', 'y', 'omega-ruby', 'alpha-sapphire', 'sun', 'moon', 'ultra-sun', 'ultra-moon', 'lets-go-pikachu', 'lets-go-eevee', 'sword', 'shield', 'scarlet', 'violet'];
function dexEntryOf(sp) {
  const es = sp.flavor_text_entries.filter((e) => e.language.name === 'es');
  const pick = DEX_VERSIONS.map((v) => es.find((e) => e.version.name === v)).find(Boolean) ?? es[0];
  return pick ? pick.flavor_text.replace(/[\s\u00ad]+/g, ' ').replace(/(\p{Ll})- (\p{Ll})/gu, '$1$2').trim() : null;
}

const { count } = await get(`${API}/pokemon-species?limit=1`);
const ids = Array.from({ length: count }, (_, i) => i + 1);
console.error(`${count} especies: nombre, stats y tipos…`);

const species = {};
const chainIds = new Set();
await mapLimit(ids, async (id) => {
  const sp = await get(`${API}/pokemon-species/${id}`);
  if (!sp) return;
  const def = sp.varieties.find((v) => v.is_default) ?? sp.varieties[0];
  const mon = await get(def.pokemon.url);
  if (!mon) return;
  const esName = sp.names.find((n) => n.language.name === 'es')?.name;
  const bySlot = [...mon.abilities].sort((a, b) => a.slot - b.slot);
  species[id] = {
    name: esName || cap(sp.name.replace(/-/g, ' ')),
    types: typesOf(mon.types),
    stats: statLine(mon),
    abilities: bySlot.filter((a) => !a.is_hidden).map((a) => a.ability.name),
    hiddenAbility: bySlot.find((a) => a.is_hidden)?.ability.name ?? null,
    ...learnsets(mon.moves),
    genderRate: sp.gender_rate,
    weight: mon.weight / 10,
    height: mon.height / 10,
    genus: sp.genera.find((g) => g.language.name === 'es')?.genus ?? null,
    dexEntry: dexEntryOf(sp),
    ...(sp.evolves_from_species ? { evolvesFrom: idFromUrl(sp.evolves_from_species.url) } : {}),
  };
  if (sp.evolution_chain) {
    species[id].chainId = idFromUrl(sp.evolution_chain.url);
    chainIds.add(species[id].chainId);
  }
});

console.error(`${chainIds.size} cadenas evolutivas…`);
const placement = {};
function walk(node, depth) {
  const below = node.evolves_to.length ? Math.max(...node.evolves_to.map((c) => walk(c, depth + 1))) : 0;
  const levels = node.evolution_details.filter((d) => d.trigger?.name === 'level-up' && d.min_level).map((d) => d.min_level);
  placement[idFromUrl(node.species.url)] = { stage: depth, chainLen: depth + 1 + below, ...(levels.length ? { evolvesAt: Math.min(...levels) } : {}) };
  return below + 1;
}
await mapLimit([...chainIds], async (cid) => {
  const chain = await get(`${API}/evolution-chain/${cid}`);
  if (chain) walk(chain.chain, 0);
});

const { results: abilityList } = await get(`${API}/ability?limit=1000`);
console.error(`${abilityList.length} habilidades…`);
const abilities = {};
await mapLimit(abilityList, async ({ url }) => {
  const ab = await get(url);
  if (!ab || !ab.is_main_series) return;
  const flavor = spanish(ab.flavor_text_entries).at(-1)?.flavor_text;
  abilities[ab.name] = {
    id: ab.id,
    name: spanish(ab.names)[0]?.name || cap(ab.name.replace(/-/g, ' ')),
    desc: (flavor || ab.effect_entries.find((e) => e.language.name === 'en')?.short_effect || '').replace(/\s+/g, ' ').trim(),
  };
});
const abilityLines = Object.keys(abilities)
  .sort((a, b) => abilities[a].id - abilities[b].id)
  .map((k) => {
    const { id, ...a } = abilities[k];
    return `  "${k}": ${JSON.stringify(a)}`;
  });
writeFileSync(ABILITIES_OUT, `{\n${abilityLines.join(',\n')}\n}\n`);
console.error(`Listo: ${abilityLines.length} habilidades en src/catalog/data/abilities.json`);

const BATTLE_FORMS = [
  'darmanitan-zen', 'aegislash-blade', 'wishiwashi-school', 'zygarde-complete', 'mimikyu-busted', 'eiscue-noice',
  'palafin-hero', 'terapagos-terastal', 'cramorant-gulping', 'cramorant-gorging', 'morpeko-hangry', 'cherrim-sunshine',
  'castform-sunny', 'castform-rainy', 'castform-snowy',
  'minior-red', 'minior-orange', 'minior-yellow', 'minior-green', 'minior-blue', 'minior-indigo', 'minior-violet',
];
console.error(`${BATTLE_FORMS.length} formas de combate…`);
const forms = {};
await mapLimit(BATTLE_FORMS, async (name) => {
  const form = await get(`${API}/pokemon-form/${name}`);
  if (!form) return;
  const mon = await get(form.pokemon.url);
  forms[name] = {
    types: typesOf(form.types?.length ? form.types : mon.types),
    stats: statLine(mon),
    sprite: name,
  };
});

const learnable = learnableMoves(species);
console.error(`${learnable.length} movimientos (Showdown + PokeAPI)…`);
const showdown = await get(SHOWDOWN_MOVES);
writeMovedex(await fetchMoves(learnable, showdown), showdown);

const placed = Object.fromEntries(
  Object.entries(species).map(([id, { chainId, ...s }]) => {
    const p = placement[id] ?? { stage: 0, chainLen: 1 };
    return [id, { ...s, stage: p.stage, chainLen: p.chainLen, ...(p.evolvesAt ? { evolvesAt: p.evolvesAt } : {}) }];
  }),
);
const header = { source: 'https://pokeapi.co', fetchedAt: new Date().toISOString().slice(0, 10), stats: ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'] };
writeCatalog({ header, species: placed, forms: Object.fromEntries(BATTLE_FORMS.filter((n) => forms[n]).map((n) => [n, forms[n]])) });
await importRegionalForms();
await syncSprites();
await syncCries();
