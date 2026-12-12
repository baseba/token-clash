#!/usr/bin/env node

import { readFileSync, writeFileSync } from 'node:fs';
import { syncSprites } from './sprites.mjs';
import { syncCries } from './sync-cries.js';

const API = 'https://pokeapi.co/api/v2';
const OUT = new URL('../src/catalog/data/pokeapi.json', import.meta.url);
const ABILITIES_OUT = new URL('../src/catalog/data/abilities.json', import.meta.url);
const MOVEDEX_OUT = new URL('../src/catalog/data/movedex.json', import.meta.url);
const REACH_OUT = new URL('../src/catalog/data/move-reach.json', import.meta.url);
const SHOWDOWN_MOVES = 'https://play.pokemonshowdown.com/data/moves.json';
const LEARNSET_GROUPS = ['black-2-white-2', 'scarlet-violet', 'sword-shield', 'ultra-sun-ultra-moon', 'sun-moon', 'omega-ruby-alpha-sapphire', 'x-y'];
const CONCURRENCY = 8;

async function get(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'token-clash-importer' } });
      if (res.ok) return await res.json();
      if (res.status === 404) return null;
      throw new Error(`${res.status} ${url}`);
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
}

async function mapLimit(items, fn) {
  const out = new Array(items.length);
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
        if (++done % 100 === 0) process.stderr.write(`  ${done}/${items.length}\n`);
      }
    }),
  );
  return out;
}

const SHOWDOWN_IDS = { 'vice-grip': 'visegrip' };
const showdownId = (moveId) => SHOWDOWN_IDS[moveId] ?? moveId.replace(/[^a-z0-9]/g, '');

const spanish = (entries) => entries.filter((e) => e.language.name === 'es');
const RETIRED_MOVE_TEXT = /no se puede usar/i;

const STAT_KEY = { atk: 'atk', def: 'def', spa: 'satk', spd: 'sdef', spe: 'spd', accuracy: 'acc', evasion: 'eva' };
const statBoosts = (boosts) => (boosts ? Object.fromEntries(Object.entries(boosts).map(([k, v]) => [STAT_KEY[k], v])) : null);
const SELF_TARGETS = new Set(['self', 'allySide', 'adjacentAllyOrSelf', 'allies']);
const FIELD_TARGETS = new Set(['all', 'foeSide']);
const WEATHER = { raindance: 'rain', sunnyday: 'sun', sandstorm: 'sand', hail: 'hail', snowscape: 'snow', snow: 'snow' };
const FLAGS = [
  'contact', 'punch', 'bite', 'sound', 'pulse', 'bullet', 'slicing', 'wind', 'dance', 'heal', 'charge', 'recharge',
  'protect', 'reflectable', 'snatch', 'mirror', 'bypasssub', 'metronome', 'powder', 'gravity', 'defrost', 'failencore',
  'nosleeptalk', 'noassist', 'failcopycat', 'failmimic', 'failinstruct', 'failmefirst', 'nosketch', 'cantusetwice',
];
const SPREAD_TARGETS = new Set(['allAdjacent', 'allAdjacentFoes']);

function secondaryOf(sec) {
  const out = { chance: sec.chance ?? 100 };
  if (sec.status) out.status = sec.status;
  if (sec.volatileStatus === 'flinch') out.flinch = true;
  if (sec.volatileStatus === 'confusion') out.confuse = true;
  if (sec.boosts) out.boosts = statBoosts(sec.boosts);
  if (sec.self?.boosts) out.self = statBoosts(sec.self.boosts);
  return Object.keys(out).length > 1 ? out : null;
}

function battleMove(sd) {
  const category = sd.category.toLowerCase();
  const m = {
    type: sd.type.toLowerCase(),
    category,
    power: sd.basePower || 0,
    accuracy: sd.accuracy === true ? null : sd.accuracy,
    pp: sd.pp,
    priority: sd.priority,
    target: SELF_TARGETS.has(sd.target) ? 'self' : FIELD_TARGETS.has(sd.target) ? 'field' : 'foe',
    flags: FLAGS.filter((f) => sd.flags?.[f]),
  };
  const secondaries = [...(sd.secondaries ?? []), ...(sd.secondary && !sd.secondaries ? [sd.secondary] : [])].map(secondaryOf).filter(Boolean);
  if (secondaries.length) m.secondary = secondaries;
  if (sd.self?.boosts) m.self = statBoosts(sd.self.boosts);
  if (sd.boosts) m.boosts = statBoosts(sd.boosts);
  if (sd.status) m.status = sd.status;
  if (sd.volatileStatus) m.volatile = sd.volatileStatus;
  if (sd.heal) m.heal = sd.heal[0] / sd.heal[1];
  if (sd.drain) m.drain = sd.drain[0] / sd.drain[1];
  if (sd.recoil) m.recoil = sd.recoil[0] / sd.recoil[1];
  if (sd.multihit) m.multihit = Array.isArray(sd.multihit) ? sd.multihit : [sd.multihit, sd.multihit];
  if (sd.critRatio > 1) m.crit = sd.critRatio - 1;
  if (sd.weather) m.weather = WEATHER[sd.weather.toLowerCase()] ?? null;
  if (sd.terrain) m.terrain = sd.terrain.replace('terrain', '');
  if (sd.ohko) m.ohko = true;
  if (sd.damage) m.fixedDamage = sd.damage;
  if (sd.selfdestruct === 'always') m.selfDestruct = true;
  if (sd.willCrit) m.crit = 3;
  if (SPREAD_TARGETS.has(sd.target)) m.spread = true;
  if (sd.breaksProtect) m.breaksProtect = true;
  if (sd.sleepUsable) m.sleepUsable = true;
  if (sd.stallingMove) m.stalling = true;
  if (sd.sideCondition) m.sideCondition = sd.sideCondition.toLowerCase();
  if (sd.pseudoWeather) m.pseudoWeather = sd.pseudoWeather.toLowerCase();
  if (sd.selfSwitch) m.selfSwitchKind = sd.selfSwitch === true ? 'switch' : String(sd.selfSwitch).toLowerCase();
  if (sd.ignoreImmunity) m.ignoresImmunity = true;
  return m;
}

const learnableMoves = (species) => [...new Set(Object.values(species).flatMap((s) => [...s.learnset.map(([moveId]) => moveId), ...Object.values(s.teachable).flat()]))];

async function fetchMoves(moveIds, showdown) {
  const unknown = moveIds.filter((moveId) => !showdown[showdownId(moveId)]);
  if (unknown.length) throw new Error(`Showdown no conoce ${unknown.join(', ')}: si allá tienen otro id, agrégalo a SHOWDOWN_IDS`);
  const moves = {};
  await mapLimit(moveIds, async (moveId) => {
    const api = await get(`${API}/move/${moveId}`);
    if (!api) throw new Error(`PokeAPI no tiene el movimiento ${moveId} que enseña a una especie`);
    const sd = showdown[showdownId(moveId)];
    const flavor = spanish(api.flavor_text_entries).map((e) => e.flavor_text).filter((t) => !RETIRED_MOVE_TEXT.test(t)).at(-1);
    moves[moveId] = {
      name: spanish(api.names)[0]?.name || sd.name,
      desc: (flavor || api.effect_entries.find((e) => e.language.name === 'en')?.short_effect || '').replace(/\s+/g, ' ').trim(),
      ...battleMove(sd),
    };
  });
  return moves;
}

function writeReaches(moveIds, showdown) {
  const reachLines = [...moveIds].sort().map((moveId) => `  "${moveId}": ${JSON.stringify(showdown[showdownId(moveId)].target)}`);
  writeFileSync(REACH_OUT, `{\n${reachLines.join(',\n')}\n}\n`);
  console.error(`Listo: ${reachLines.length} alcances en src/catalog/data/move-reach.json`);
}

function writeMovedex(movedex, showdown) {
  const moveLines = Object.keys(movedex)
    .sort()
    .map((k) => `  "${k}": ${JSON.stringify(movedex[k])}`);
  writeFileSync(MOVEDEX_OUT, `{\n${moveLines.join(',\n')}\n}\n`);
  console.error(`Listo: ${moveLines.length} movimientos en src/catalog/data/movedex.json`);
  writeReaches(Object.keys(movedex), showdown);
}

if (process.argv.includes('--reach-only')) {
  writeReaches(Object.keys(JSON.parse(readFileSync(MOVEDEX_OUT, 'utf8'))), await get(SHOWDOWN_MOVES));
  process.exit(0);
}

if (process.argv.includes('--missing-moves')) {
  const movedex = JSON.parse(readFileSync(MOVEDEX_OUT, 'utf8'));
  const missing = learnableMoves(JSON.parse(readFileSync(OUT, 'utf8')).species).filter((moveId) => !movedex[moveId]);
  console.error(`${missing.length} movimientos que las especies aprenden y faltan: ${missing.join(', ')}`);
  const showdown = await get(SHOWDOWN_MOVES);
  writeMovedex({ ...movedex, ...(await fetchMoves(missing, showdown)) }, showdown);
  process.exit(0);
}

const TEACH_ORIGIN = { machine: 'machine', tutor: 'tutor', egg: 'egg' };

function learnsets(moves) {
  for (const group of LEARNSET_GROUPS) {
    const levelUp = new Map();
    const teach = {};
    for (const m of moves) {
      for (const d of m.version_group_details) {
        if (d.version_group.name !== group) continue;
        const method = d.move_learn_method.name;
        if (method === 'level-up') levelUp.set(m.move.name, Math.min(levelUp.get(m.move.name) ?? Infinity, d.level_learned_at));
        else (teach[TEACH_ORIGIN[method] ?? 'other'] ??= new Set()).add(m.move.name);
      }
    }
    if (!levelUp.size) continue;
    return {
      learnset: [...levelUp].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])),
      teachable: Object.fromEntries(
        Object.entries(teach)
          .map(([origin, ids]) => [origin, [...ids].filter((id) => !levelUp.has(id)).sort()])
          .filter(([, ids]) => ids.length),
      ),
    };
  }
  return { learnset: [], teachable: {} };
}

const idFromUrl = (url) => Number(url.match(/\/(\d+)\/?$/)[1]);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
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
  const stat = Object.fromEntries(mon.stats.map((s) => [s.stat.name, s.base_stat]));
  const types = [...mon.types].sort((a, b) => a.slot - b.slot).map((t) => t.type.name);
  const esName = sp.names.find((n) => n.language.name === 'es')?.name;
  const bySlot = [...mon.abilities].sort((a, b) => a.slot - b.slot);
  species[id] = {
    name: esName || cap(sp.name.replace(/-/g, ' ')),
    types,
    stats: [stat.hp, stat.attack, stat.defense, stat['special-attack'], stat['special-defense'], stat.speed],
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
  const typesOf = (list) => [...list].sort((a, b) => a.slot - b.slot).map((t) => t.type.name);
  const stat = Object.fromEntries(mon.stats.map((x) => [x.stat.name, x.base_stat]));
  forms[name] = {
    types: typesOf(form.types?.length ? form.types : mon.types),
    stats: [stat.hp, stat.attack, stat.defense, stat['special-attack'], stat['special-defense'], stat.speed],
    sprite: name,
  };
});

const learnable = learnableMoves(species);
console.error(`${learnable.length} movimientos (Showdown + PokeAPI)…`);
const showdown = await get(SHOWDOWN_MOVES);
writeMovedex(await fetchMoves(learnable, showdown), showdown);

const lines = Object.keys(species)
  .map(Number)
  .sort((a, b) => a - b)
  .map((id) => {
    const { chainId, ...s } = species[id];
    const p = placement[id] ?? { stage: 0, chainLen: 1 };
    return `  "${id}": ${JSON.stringify({ ...s, stage: p.stage, chainLen: p.chainLen, ...(p.evolvesAt ? { evolvesAt: p.evolvesAt } : {}) })}`;
  });

const header = { source: 'https://pokeapi.co', fetchedAt: new Date().toISOString().slice(0, 10), stats: ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'] };
const head = JSON.stringify(header, null, 1).slice(0, -2);
const formLines = BATTLE_FORMS.filter((n) => forms[n]).map((n) => `  "${n}": ${JSON.stringify(forms[n])}`);
writeFileSync(OUT, `${head},\n "species": {\n${lines.join(',\n')}\n },\n "forms": {\n${formLines.join(',\n')}\n }\n}\n`);
console.error(`Listo: ${lines.length} especies en src/catalog/data/pokeapi.json`);
await syncSprites();
await syncCries();
