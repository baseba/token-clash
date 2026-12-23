import { readFileSync, writeFileSync } from 'node:fs';

export const API = 'https://pokeapi.co/api/v2';
export const SHOWDOWN_MOVES = 'https://play.pokemonshowdown.com/data/moves.json';
const LEARNSET_GROUPS = ['black-2-white-2', 'scarlet-violet', 'sword-shield', 'ultra-sun-ultra-moon', 'sun-moon', 'omega-ruby-alpha-sapphire', 'x-y'];
const CONCURRENCY = 8;
const RETIRED_MOVE_TEXT = /no se puede usar/i;

const OWN_DESCRIPTIONS = JSON.parse(readFileSync(new URL('./spanish-descriptions.json', import.meta.url), 'utf8'));

export function descriptionOf(kind, key, flavor) {
  const text = flavor || OWN_DESCRIPTIONS[kind][key];
  if (!text) throw new Error(`PokeAPI no describe ${key} en español: agrega su texto a scripts/spanish-descriptions.json`);
  return text.replace(/\s+/g, ' ').trim();
}

export const spanish = (entries) => entries.filter((e) => e.language.name === 'es');

export async function get(url, tries = 4) {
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

export async function mapLimit(items, fn) {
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
export const showdownId = (moveId) => SHOWDOWN_IDS[moveId] ?? moveId.replace(/[^a-z0-9]/g, '');

const TEACH_ORIGIN = { machine: 'machine', tutor: 'tutor', egg: 'egg' };

export function learnsets(moves) {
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

export const idFromUrl = (url) => Number(url.match(/\/(\d+)\/?$/)[1]);
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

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

export const learnableMoves = (species) => [...new Set(Object.values(species).flatMap((s) => [...s.learnset.map(([moveId]) => moveId), ...Object.values(s.teachable).flat()]))];

export async function fetchMoves(moveIds, showdown) {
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
      desc: descriptionOf('moves', moveId, flavor),
      ...battleMove(sd),
    };
  });
  return moves;
}

export const statLine = (mon) => {
  const stat = Object.fromEntries(mon.stats.map((s) => [s.stat.name, s.base_stat]));
  return [stat.hp, stat.attack, stat.defense, stat['special-attack'], stat['special-defense'], stat.speed];
};

export const typesOf = (list) => [...list].sort((a, b) => a.slot - b.slot).map((t) => t.type.name);

const CATALOG = new URL('../src/catalog/data/pokeapi.json', import.meta.url);
const MOVEDEX = new URL('../src/catalog/data/movedex.json', import.meta.url);
const REACHES = new URL('../src/catalog/data/move-reach.json', import.meta.url);

export const readCatalog = () => JSON.parse(readFileSync(CATALOG, 'utf8'));
export const readMovedex = () => JSON.parse(readFileSync(MOVEDEX, 'utf8'));

export function writeCatalog({ header, species, forms }) {
  const head = JSON.stringify(header, null, 1).slice(0, -2);
  const lines = Object.keys(species)
    .map(Number)
    .sort((a, b) => a - b)
    .map((id) => `  "${id}": ${JSON.stringify(species[id])}`);
  const formLines = Object.entries(forms).map(([name, form]) => `  "${name}": ${JSON.stringify(form)}`);
  writeFileSync(CATALOG, `${head},\n "species": {\n${lines.join(',\n')}\n },\n "forms": {\n${formLines.join(',\n')}\n }\n}\n`);
  console.error(`Listo: ${lines.length} especies en src/catalog/data/pokeapi.json`);
}

export function writeMovedex(movedex, showdown) {
  const moveLines = Object.keys(movedex)
    .sort()
    .map((k) => `  "${k}": ${JSON.stringify(movedex[k])}`);
  writeFileSync(MOVEDEX, `{\n${moveLines.join(',\n')}\n}\n`);
  console.error(`Listo: ${moveLines.length} movimientos en src/catalog/data/movedex.json`);
  writeReaches(Object.keys(movedex), showdown);
}

export function writeReaches(moveIds, showdown) {
  const reachLines = [...moveIds].sort().map((moveId) => `  "${moveId}": ${JSON.stringify(showdown[showdownId(moveId)].target)}`);
  writeFileSync(REACHES, `{\n${reachLines.join(',\n')}\n}\n`);
  console.error(`Listo: ${reachLines.length} alcances en src/catalog/data/move-reach.json`);
}
