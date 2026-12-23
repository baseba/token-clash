import { abilityInfo } from '../../catalog/domain/abilities.js';
import { abilityOptions, dexNumber, distinctSpecies, genderFor, moveOrigins, natureFor, natureInfo, NATURE_KEYS, speciesData, spriteOf } from '../../catalog/domain/creatures.js';
import { buildFighter, movepool, movesetFor, MOVES_PER_FIGHTER } from '../../combat/domain/fighter.js';
import { onlyInDoubles } from '../../combat/domain/moves.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import type { Trainer } from '../domain/trainer.js';
import { isContributor } from '../domain/contributors.js';
import { recycleReward } from '../domain/recycling.js';
import { SHOP_ITEMS } from '../../catalog/domain/shop.js';

export function trainerSummary(trainer: Trainer) {
  return {
    id: trainer.id,
    name: trainer.name,
    avatar: trainer.look,
    frame: trainer.equipped?.frame ?? null,
    wins: trainer.wins,
    losses: trainer.losses,
    rosterSize: trainer.speciesCount,
    shinies: trainer.shinies,
    totalTokens: trainer.totalTokens,
  };
}

export function shopSummary(trainer: Trainer) {
  return { balance: trainer.balance, earned: trainer.earned, recycled: trainer.recycledTokens, spent: trainer.shopSpent ?? 0, total: trainer.totalTokens, updatedAt: trainer.updatedAt ?? null, owned: trainer.owned ?? [], equipped: { ball: trainer.ball, window: trainer.equipped?.window ?? null, frame: trainer.equipped?.frame ?? null } };
}

export function shopView(trainer: Trainer) {
  return { ...shopSummary(trainer), avatar: trainer.look, items: SHOP_ITEMS.map((item) => ({ ...item, owned: trainer.owns(item.id) })) };
}

const recycledMon = ({ id, finalID, rarity, shiny, gender }: Pick<RosterEntry, 'id' | 'finalID' | 'rarity' | 'shiny' | 'gender'>) => ({ id, name: speciesData(finalID)?.name ?? `#${finalID}`, sprite: spriteOf(finalID), rarity, shiny, gender: genderFor({ id, finalID, gender }) });

export function recyclingView(trainer: Trainer) {
  return {
    ...shopSummary(trainer),
    duplicates: trainer.recyclable.map((duplicate) => ({ ...recycledMon(duplicate), level: duplicate.level, tokens: recycleReward(duplicate) })),
    history: [...(trainer.recycled ?? [])].reverse().map((record) => ({ ...recycledMon(record), tokens: record.tokens, at: record.at })),
  };
}

function rosterMon(entry: RosterEntry) {
  const { uid, name, speciesName, speciesId, types, rarity, shiny, level, stats, sprite, floats, abilityInfo: ability, gender } = buildFighter(entry);
  return { uid, name, speciesName, speciesId, types, rarity, shiny, level, stats, sprite, floats, abilityInfo: ability, gender, dex: dexNumber(entry.finalID), species: distinctSpecies(entry.finalID), nickname: entry.nickname || null };
}

const formView = (form: number) => ({ id: form, name: speciesData(form)?.name ?? `#${form}`, sprite: spriteOf(form), types: speciesData(form)?.types ?? [] });

export function myView(trainer: Trainer, aiLevels: string[]) {
  return {
    ...trainerSummary(trainer),
    hasPassword: trainer.hasPassword,
    github: trainer.github?.login ?? null,
    contributor: isContributor(trainer.github),
    team: trainer.teamEntries().map((entry) => entry.id),
    preferred: trainer.preferred,
    aiLevels,
    shop: shopSummary(trainer),
    roster: trainer.collection
      .map((entry) => ({ ...rosterMon(entry), forms: trainer.formsFor(entry).map(formView) }))
      .sort((a, b) => a.dex - b.dex || a.speciesId - b.speciesId),
  };
}

export function monDetail(entry: RosterEntry) {
  const chosen = new Set(movesetFor(entry));
  const origins = moveOrigins(entry);
  return {
    ...buildFighter(entry),
    dex: dexNumber(entry.finalID),
    species: distinctSpecies(entry.finalID),
    nickname: entry.nickname || null,
    movepool: movepool(entry).map((m) => ({
      ...origins.get(m.key),
      key: m.key,
      name: m.name,
      desc: m.desc,
      type: m.type,
      category: m.category,
      power: m.power,
      accuracy: m.accuracy,
      pp: m.pp,
      priority: m.priority,
      contact: m.flags.includes('contact'),
      supported: m.supported,
      doublesOnly: onlyInDoubles(m.key),
      chosen: chosen.has(m.key),
    })),
    abilityOptions: abilityOptions(entry).map((a) => ({ ...abilityInfo(a.key), hidden: a.hidden })),
    currentNature: natureInfo(natureFor(entry) ?? 'hardy'),
    savedNature: entry.nature ?? null,
    natureOptions: NATURE_KEYS.map(natureInfo),
    maxMoves: MOVES_PER_FIGHTER,
  };
}
