import { abilityFor, abilityOptions } from '../../catalog/domain/creatures.js';
import { hash, rng, type Random } from '../../shared/domain/random.js';
import type { Ivs, RosterEntry } from '../../catalog/domain/roster-entry.js';
import { MAX_LEVEL, PARTY_LIMIT, RECRUIT_LINE, ROOMS, START_LEVEL, STARTERS, TWIST_KEYS, type RoomKind, type TwistKey } from '../../catalog/domain/tower-cast.js';
import type { AiLevel } from '../../combat/domain/ai.js';
import { MOVES_PER_FIGHTER } from '../../combat/domain/fighter.js';
import { conflict, invalid } from '../../shared/domain/errors.js';
import { DETOURS, fitToParty, floorAt, isBoss, isLastFloor, levelCap, roomsAt, type Floor, type Rolls } from './floors.js';
import { foePicks, foeTeam } from './foe-team.js';
import { BATTLE_SIZE } from '../../combat/domain/battle.js';
import { evolutionPath, expForLevel, expYield, formAtLevel, levelForExp, levelMovesUpTo, movesAtLevel, lineOf } from './growth.js';
import { labOffers, natureOf, offerMoves, recruitOffers, type Offer } from './lab.js';
import { floorScore, totalPoints, type FloorScore } from './score.js';
import { canLearn, cordEvolution, DETAIL_RETURNS_AFTER, isNature, lockedAbilities, offeredAt, PARTY_REWARDS, restRewards, statRoom, stoneEvolution, train, TWIST_REWARDS, type OfferedReward, type RestContext, type Reward, type StatKey, type TrainingChange } from './rewards.js';

export type RunPhase =
  | { status: 'drafting' }
  | { status: 'climbing'; room: RoomKind | null; challengeId: string | null; lastResult: FloorResult | null }
  | { status: 'resting'; lastResult: FloorResult }
  | { status: 'lost'; room: RoomKind | null; lastResult: FloorResult; finishedAt: number }
  | { status: 'cleared'; lastResult: FloorResult; finishedAt: number }
  | { status: 'abandoned'; room: RoomKind | null; lastResult: FloorResult | null; finishedAt: number };
export type RunStatus = RunPhase['status'];
export const OPEN_STATUSES: readonly RunStatus[] = ['drafting', 'climbing', 'resting'];

export interface TowerMon {
  uid: string;
  entry: RosterEntry;
  speciesId: number;
  level: number;
  exp: number;
  moves: string[];
  known: string[];
  ability: string | null;
  abilities: string[];
  nature: string | null;
  evs: Ivs;
  broughtIvs: Ivs;
  heldAt?: number | null;
  item?: string | null;
}

export interface Growth {
  uid: string;
  fromLevel: number;
  toLevel: number;
  fromSpecies: number;
  toSpecies: number;
  learned: string[];
}

export interface FloorResult {
  floor: number;
  room?: RoomKind | null;
  won: boolean;
  growth: Growth[];
}

export interface RewardChoice {
  uid: string;
  replace?: string | null;
  ability?: string | null;
  nature?: string | null;
  stat?: StatKey | null;
}

export interface TowerRunState {
  id: string;
  trainerId: string;
  difficulty: AiLevel;
  length: number | null;
  seed: string;
  phase: RunPhase;
  floor: number;
  party: TowerMon[];
  offers: Offer[];
  rewards: Reward[];
  offered: OfferedReward[];
  taught: string[];
  picks: number;
  rerolls: number;
  rolls: Rolls;
  log: FloorScore[];
  detourAt: number | null;
  twist: TwistKey | null;
  cleared: number;
  createdAt: number;
  updatedAt: number;
}

function monFrom(offer: Offer): TowerMon {
  const known = levelMovesUpTo(offer.speciesId, offer.level);
  const ability = abilityFor({ ...offer.entry, finalID: offer.speciesId });
  return {
    uid: offer.entry.id,
    entry: offer.entry,
    speciesId: offer.speciesId,
    level: offer.level,
    exp: expForLevel(offer.level),
    moves: offerMoves(offer),
    known: [...new Set([...known, ...movesAtLevel(offer.speciesId, offer.level)])],
    ability,
    abilities: ability ? [ability] : [],
    nature: natureOf(offer.entry),
    evs: { ...NO_EVS },
    broughtIvs: offer.entry.ivs,
  };
}

const canEvolveFurther = (mon: TowerMon): boolean => {
  const path = evolutionPath(mon.entry.finalID);
  return path.indexOf(mon.speciesId) < path.length - 1;
};

const NO_EVS: Ivs = { hp: 0, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 };
export const REROLLS_PER_REST = 1;
const CATCH_UP_PER_LEVEL = 0.35;
const REST_PICKS = 2;
const ROOM_REWARDS = 5;
const BOSS_PICKS = 2;

export class TowerRun implements TowerRunState {
  id: string;
  trainerId: string;
  difficulty: AiLevel;
  length: number | null;
  seed: string;
  phase: RunPhase;
  floor: number;
  party: TowerMon[];
  offers: Offer[];
  rewards: Reward[];
  offered: OfferedReward[];
  taught: string[];
  picks: number;
  rerolls: number;
  rolls: Rolls;
  log: FloorScore[];
  detourAt: number | null;
  twist: TwistKey | null;
  cleared: number;
  createdAt: number;
  updatedAt: number;

  private constructor(state: TowerRunState) {
    this.id = state.id;
    this.trainerId = state.trainerId;
    this.difficulty = state.difficulty;
    this.length = state.length;
    this.seed = state.seed;
    this.phase = state.phase;
    this.floor = state.floor;
    this.party = state.party;
    this.offers = state.offers;
    this.rewards = state.rewards;
    this.offered = state.offered;
    this.taught = state.taught;
    this.picks = state.picks;
    this.rerolls = state.rerolls;
    this.rolls = state.rolls;
    this.log = state.log;
    this.detourAt = state.detourAt;
    this.twist = state.twist;
    this.cleared = state.cleared;
    this.createdAt = state.createdAt;
    this.updatedAt = state.updatedAt;
  }

  static restore(state: TowerRunState): TowerRun {
    return new TowerRun(state);
  }

  static start(input: { id: string; trainerId: string; difficulty: AiLevel; length: number | null; roster: readonly RosterEntry[]; at: number; random?: Random }): TowerRun {
    if (!input.roster.length) throw invalid('Necesitas Pokémon en tu colección para subir a la torre.');
    const seed = input.id;
    return new TowerRun({
      id: input.id,
      trainerId: input.trainerId,
      difficulty: input.difficulty,
      length: input.length,
      seed,
      phase: { status: 'drafting' },
      floor: 1,
      party: [],
      offers: labOffers(input.roster, START_LEVEL, input.random ?? rng(`${seed}:lab`)),
      rewards: [],
      offered: [],
      taught: [],
      picks: 0,
      rerolls: 0,
      rolls: {},
      log: [],
      detourAt: null,
      twist: TWIST_KEYS[hash(`${seed}:twist`) % TWIST_KEYS.length],
      cleared: 0,
      createdAt: input.at,
      updatedAt: input.at,
    });
  }

  get status(): RunStatus {
    return this.phase.status;
  }

  get room(): RoomKind | null {
    return 'room' in this.phase ? this.phase.room : null;
  }

  get challengeId(): string | null {
    return 'challengeId' in this.phase ? this.phase.challengeId : null;
  }

  get lastResult(): FloorResult | null {
    return 'lastResult' in this.phase ? this.phase.lastResult : null;
  }

  get finishedAt(): number | null {
    return 'finishedAt' in this.phase ? this.phase.finishedAt : null;
  }

  get points(): number {
    return totalPoints(this.log);
  }

  get open(): boolean {
    return OPEN_STATUSES.includes(this.status);
  }

  get starters(): number {
    return Math.min(STARTERS, this.offers.length);
  }

  draft(offerIds: readonly string[], at: number): void {
    if (this.status !== 'drafting') throw conflict('Ya elegiste a tu equipo.');
    const picked = offerIds.map((id) => this.offers.find((offer) => offer.id === id));
    if (picked.length !== this.starters || new Set(offerIds).size !== offerIds.length || picked.some((offer) => !offer))
      throw invalid(`Elige ${this.starters} Pokémon de las ofertas.`);
    this.party = (picked as Offer[]).map(monFrom);
    this.offers = [];
    this.phase = { status: 'climbing', room: null, challengeId: null, lastResult: null };
    this.rollFloor(at);
    this.updatedAt = at;
  }

  private rollFloor(at: number): void {
    this.rolls = { ...this.rolls, [this.floor]: hash(`${this.seed}:${this.floor}:${at}`).toString(36) };
  }

  floorAt(number: number, room: RoomKind | null = null): Floor {
    const floor = floorAt(number, this.length, this.difficulty, this.seed, room, this.rolls, this.twist);
    return number === this.floor ? fitToParty(floor, this.party.map((mon) => mon.level)) : floor;
  }

  currentFloor(): Floor {
    return this.floorAt(this.floor, this.room);
  }

  rooms(): RoomKind[] {
    return this.status === 'climbing' && !this.room ? roomsAt(this.floor, this.length, this.seed, this.rolls, this.twist, this.detourAt) : [];
  }

  roomFloors(): Floor[] {
    return this.rooms().map((room) => this.floorAt(this.floor, room));
  }

  get mustChooseRoom(): boolean {
    return this.rooms().length > 0;
  }

  chooseRoom(room: RoomKind, { at, roster, releaseUid = null }: { at: number; roster: readonly RosterEntry[]; releaseUid?: string | null }): void {
    if (!this.rooms().includes(room)) throw invalid('Ese camino no está en este piso.');
    if (room === 'deal' && (this.party.length <= 1 || !this.party.some((mon) => mon.uid === releaseUid))) throw invalid('El pacto pide a uno de tu equipo, y no puedes quedarte sin Pokémon.');
    this.phase = { status: 'climbing', room, challengeId: null, lastResult: this.lastResult };
    this.updatedAt = at;
    if (DETOURS.includes(room)) this.detourAt = this.floor;
    if (ROOMS[room].battle) return;
    if (room === 'deal') this.party.splice(this.party.indexOf(this.member(releaseUid as string)), 1);
    const floor = this.currentFloor();
    const random = rng(`${this.seed}:room:${floor.number}`);
    this.phase = { status: 'resting', lastResult: { floor: floor.number, room, won: true, growth: [] } };
    this.cleared = floor.number;
    this.floor += 1;
    this.rerolls = REROLLS_PER_REST;
    if (room === 'den') {
      this.rewards = [];
      this.picks = 0;
      this.offers = this.recruits(floor, roster, random);
      return;
    }
    this.picks = REST_PICKS;
    this.offerRewards(floor, restRewards(this.rewardTargets(), this.restContext(floor, { count: ROOM_REWARDS, minTier: room === 'deal' ? 'epic' : 'rare' }), random));
    this.offers = [];
  }

  foeTeam(): RosterEntry[] {
    return this.foeTeamAt(this.currentFloor());
  }

  foeTeamAt(floor: Floor): RosterEntry[] {
    const party = this.party.map((mon) => ({ ivs: mon.broughtIvs, evs: mon.evs }));
    const met = this.log.filter((entry) => entry.floor < floor.number).flatMap((entry) => entry.lines ?? []);
    return foeTeam(floor, this.difficulty, rng(`${this.seed}:${this.rolls[floor.number]}:foe:${floor.number}`), party, met);
  }

  foePicks(): number[] {
    const floor = this.currentFloor();
    const random = rng(`${this.seed}:${this.rolls[floor.number]}:picks:${floor.number}:${this.log.length}`);
    return foePicks(floor, this.foeTeam(), this.difficulty, random, BATTLE_SIZE, this.party.map((mon) => mon.speciesId));
  }

  battleTeam(): RosterEntry[] {
    return this.party.map((mon) => ({
      ...mon.entry,
      finalID: mon.speciesId,
      level: mon.level,
      battleLevel: mon.level,
      battleIvs: mon.entry.ivs,
      moveset: mon.moves,
      ...(mon.ability ? { abilityChoice: mon.ability } : {}),
      ...(mon.nature ? { natureChoice: mon.nature } : {}),
      ...(mon.item ? { heldItem: mon.item } : {}),
      evs: mon.evs,
    }));
  }

  enterBattle(challengeId: string, at: number): void {
    const phase = this.phase;
    if (phase.status !== 'climbing') throw conflict('Ahora no hay nada que pelear.');
    if (this.mustChooseRoom) throw conflict('Primero elige tu camino en este piso.');
    this.phase = { ...phase, challengeId };
    this.updatedAt = at;
  }

  battleFinished(challengeId: string, won: boolean, { at, roster }: { at: number; roster: readonly RosterEntry[] }): boolean {
    if (this.challengeId !== challengeId) return false;
    this.updatedAt = at;
    if (!won) {
      this.phase = { status: 'lost', room: this.room, lastResult: { floor: this.floor, won: false, growth: [] }, finishedAt: at };
      return true;
    }
    const floor = this.currentFloor();
    this.log = [...this.log, floorScore(floor, this.foeTeam(), this.difficulty, this.twist)];
    const lastResult = { floor: floor.number, room: floor.room, won: true, growth: this.gainExperience(floor) };
    this.cleared = floor.number;
    if (isLastFloor(floor.number, this.length)) {
      this.phase = { status: 'cleared', lastResult, finishedAt: at };
      return true;
    }
    this.floor += 1;
    this.phase = { status: 'resting', lastResult };
    this.rerolls = REROLLS_PER_REST;
    this.picks = isBoss(floor.kind) ? BOSS_PICKS : 1;
    const random = rng(`${this.seed}:rest:${floor.number}`);
    this.offerRewards(floor, restRewards(this.rewardTargets(), this.restContext(floor), random));
    this.offers = isBoss(floor.kind) ? this.recruits(floor, roster, random) : [];
    return true;
  }

  rewardTargets() {
    return this.party.map((mon) => ({ uid: mon.uid, speciesId: mon.speciesId, finalId: mon.entry.finalID, level: mon.level, known: mon.known, abilities: mon.abilities, evs: mon.evs, ivs: mon.entry.ivs, nature: mon.nature, shiny: mon.entry.shiny, item: mon.item ?? null }));
  }

  private offerRewards(floor: Floor, rewards: Reward[]): void {
    this.rewards = rewards;
    this.offered = [...this.offered.filter((past) => past.floor >= floor.number - DETAIL_RETURNS_AFTER), ...offeredAt(floor.number, rewards)];
  }

  private restContext(floor: Floor, overrides: Partial<RestContext> = {}): RestContext {
    const boss = isBoss(floor.kind);
    const minTier = floor.room === 'hideout' ? 'epic' : boss || floor.room === 'tough' ? 'rare' : 'common';
    return {
      floor: floor.number,
      boss,
      cap: levelCap(this.floor),
      minTier,
      ...(floor.room === 'calm' && this.twist !== 'breeze' ? { maxTier: 'common' as const } : {}),
      recruitable: !boss,
      offered: this.offered,
      ...(this.twist ? TWIST_REWARDS[this.twist] ?? {} : {}),
      ...overrides,
    };
  }

  reroll(at: number): void {
    const phase = this.phase;
    if (phase.status !== 'resting' || !this.rewards.length) throw conflict('No hay premios que cambiar.');
    if (this.rerolls <= 0) throw conflict('Ya cambiaste los premios de esta parada.');
    this.rerolls -= 1;
    const previous = this.rewards;
    const floor = this.floorAt(this.floor - 1);
    const tiers = previous.map((reward) => reward.tier);
    const minTier = tiers.includes('epic') ? 'epic' : tiers.includes('rare') ? 'rare' : 'common';
    const drawn = restRewards(this.rewardTargets(), this.restContext(floor, { minTier, count: previous.length, extra: 0, maxTier: minTier === 'common' ? 'common' : undefined }), rng(`${this.seed}:reroll:${this.floor}:${this.rerolls}`));
    this.offerRewards(floor, drawn.map((reward) => ({ ...reward, id: `${reward.id}:r${this.rerolls}` })));
    this.updatedAt = at;
  }

  private gainExperience(floor: Floor): Growth[] {
    const foes = this.foeTeam();
    const nextCap = Math.min(MAX_LEVEL, levelCap(floor.number + 1));
    const cap = expForLevel(nextCap);
    return this.party.map((mon) => {
      const gained = foes.reduce((sum, foe) => sum + expYield({ speciesId: foe.finalID, level: foe.level }, mon.level, isBoss(floor.kind)), 0);
      const catchUp = 1 + CATCH_UP_PER_LEVEL * Math.max(0, nextCap - mon.level);
      return this.grow(mon, Math.max(mon.exp, Math.min(cap, mon.exp + Math.round(gained * catchUp))));
    });
  }

  private grow(mon: TowerMon, exp: number): Growth {
    const before = { level: mon.level, speciesId: mon.speciesId };
    mon.exp = exp;
    mon.level = levelForExp(exp);
    const path = evolutionPath(mon.entry.finalID);
    const natural = formAtLevel(mon.entry.finalID, mon.level);
    const held = mon.heldAt != null;
    mon.speciesId = held ? mon.speciesId : path[Math.max(path.indexOf(natural), path.indexOf(mon.speciesId))];
    this.settleForm(mon, before.speciesId);
    const learned = this.learn(mon);
    return { uid: mon.uid, fromLevel: before.level, toLevel: mon.level, fromSpecies: before.speciesId, toSpecies: mon.speciesId, learned };
  }

  private learn(mon: TowerMon): string[] {
    const taught = this.taught.filter((move) => canLearn(mon.speciesId, move));
    const learned = [...new Set([...levelMovesUpTo(mon.speciesId, mon.level), ...taught])].filter((id) => !mon.known.includes(id));
    mon.known.push(...learned);
    for (const id of learned) if (mon.moves.length < MOVES_PER_FIGHTER) mon.moves.push(id);
    return learned;
  }

  private settleForm(mon: TowerMon, fromSpecies: number): void {
    if (mon.speciesId === fromSpecies) return;
    const ability = abilityFor({ ...mon.entry, finalID: mon.speciesId, ...(mon.ability ? { abilityChoice: mon.ability } : {}) });
    const options = abilityOptions({ finalID: mon.speciesId }).map((option) => option.key);
    mon.abilities = [...new Set([...mon.abilities.filter((key) => options.includes(key)), ...(ability ? [ability] : [])])];
    mon.ability = ability;
  }

  private evolveNow(mon: TowerMon, next: number | null): Growth {
    if (!next) throw invalid('Ese Pokémon no puede evolucionar con esto ahora.');
    mon.heldAt = null;
    const before = { speciesId: mon.speciesId };
    mon.speciesId = next;
    this.settleForm(mon, before.speciesId);
    const learned = this.learn(mon);
    return { uid: mon.uid, fromLevel: mon.level, toLevel: mon.level, fromSpecies: before.speciesId, toSpecies: mon.speciesId, learned };
  }

  private recruits(floor: Floor, roster: readonly RosterEntry[], random: Random, at: number | null = null): Offer[] {
    const level = at ?? Math.max(START_LEVEL, Math.round(this.party.reduce((sum, mon) => sum + mon.level, 0) / this.party.length) - 2);
    const guide = floor.foe ? { key: floor.foe.key, title: `${floor.foe.title} ${floor.foe.name}`, line: RECRUIT_LINE, type: floor.type } : { key: 'den', title: 'Madriguera', line: RECRUIT_LINE, type: null };
    return recruitOffers(roster, this.party.map((mon) => lineOf(mon.entry.finalID)), guide, level, random);
  }

  private member(uid: string): TowerMon {
    const mon = this.party.find((candidate) => candidate.uid === uid);
    if (!mon) throw invalid('Ese Pokémon no está en tu equipo.');
    return mon;
  }

  private assertEditable(): void {
    if (this.status !== 'climbing' && this.status !== 'resting') throw conflict('Ahora no puedes cambiar tu equipo.');
  }

  takeReward(rewardId: string, choice: RewardChoice, { at, roster }: { at: number; roster: readonly RosterEntry[] }): Growth[] {
    const phase = this.phase;
    if (phase.status !== 'resting' || this.picks <= 0) throw conflict('No hay premios que tomar ahora.');
    const reward = this.rewards.find((candidate) => candidate.id === rewardId);
    if (!reward) throw invalid('Ese premio no existe.');
    if (!PARTY_REWARDS.includes(reward.kind) && !reward.fits.includes(choice.uid)) throw invalid('Ese Pokémon no puede usar este premio.');
    const growth = this.applyReward(reward, choice, phase.lastResult, roster);
    this.picks -= 1;
    this.rewards = this.picks > 0 ? this.rewards.filter((candidate) => candidate.id !== rewardId) : [];
    const changed = new Set(growth.map((entry) => entry.uid));
    this.phase = { ...phase, lastResult: { ...phase.lastResult, growth: [...phase.lastResult.growth.filter((entry) => !changed.has(entry.uid)), ...growth] } };
    this.updatedAt = at;
    return growth;
  }

  private applyReward(reward: Reward, choice: RewardChoice, lastResult: FloorResult, roster: readonly RosterEntry[]): Growth[] {
    const lastFloor = () => this.floorAt(this.floor - 1, lastResult.room ?? null);
    const levelUp = (mon: TowerMon, levels: number) => this.grow(mon, Math.max(mon.exp, expForLevel(Math.min(levelCap(this.floor), mon.level + levels))));
    switch (reward.kind) {
      case 'egg':
        this.offers = this.recruits(lastFloor(), roster, rng(`${this.seed}:egg:${this.floor}`));
        return [];
      case 'goldenEgg':
        this.offers = this.recruits(lastFloor(), roster, rng(`${this.seed}:egg:${this.floor}`), Math.max(...this.party.map((mon) => mon.level)));
        return [];
      case 'feather': {
        const feather = { kind: reward.kind, stat: choice.stat ?? reward.stat };
        for (const member of this.party) this.applyTraining(member, feather);
        return [];
      }
      case 'candy':
      case 'expCandy':
      case 'expShare':
      case 'candyJar':
        return this.party.filter((member) => reward.fits.includes(member.uid)).map((member) => levelUp(member, reward.levels));
      case 'tm':
      case 'tutor':
      case 'eggMove':
      case 'powerTm':
      case 'mushroom':
      case 'memory':
      case 'gem':
      case 'supportTm':
      case 'quickClaw':
      case 'teraShard':
        this.taught = [...new Set([...this.taught, reward.move])];
        for (const member of this.party) if (!member.known.includes(reward.move) && (reward.fits.includes(member.uid) || canLearn(member.speciesId, reward.move))) member.known.push(reward.move);
        this.equip(this.member(choice.uid), reward.move, choice.replace ?? null);
        return [];
      case 'vitamin':
      case 'bottleCap': {
        const mon = this.member(choice.uid);
        const change = { kind: reward.kind, stat: choice.stat ?? reward.stat };
        if (!statRoom(change, { evs: mon.evs, ivs: mon.entry.ivs })) throw invalid('Ese stat ya está al máximo: elige otro.');
        this.applyTraining(mon, change);
        return [];
      }
      case 'machoBrace':
      case 'vitaminBag':
      case 'weights':
      case 'goldCap':
      case 'idealMint':
        this.applyTraining(this.member(choice.uid), reward);
        return [];
      case 'capsule':
      case 'patch': {
        const mon = this.member(choice.uid);
        const options = lockedAbilities(mon, reward.kind === 'patch');
        if (!choice.ability || !options.includes(choice.ability)) throw invalid('Elige una habilidad que aún no tenga.');
        mon.abilities = [...new Set([...mon.abilities, choice.ability])];
        mon.ability = choice.ability;
        return [];
      }
      case 'stone': {
        const mon = this.member(choice.uid);
        return [this.evolveNow(mon, stoneEvolution({ speciesId: mon.speciesId, finalId: mon.entry.finalID, level: mon.level }))];
      }
      case 'linkingCord': {
        const mon = this.member(choice.uid);
        return [this.evolveNow(mon, cordEvolution({ speciesId: mon.speciesId, finalId: mon.entry.finalID, level: mon.level }))];
      }
      case 'mint': {
        const mon = this.member(choice.uid);
        if (!choice.nature || !isNature(choice.nature)) throw invalid('Elige una naturaleza.');
        mon.nature = choice.nature;
        return [];
      }
      case 'shinyCharm': {
        const mon = this.member(choice.uid);
        mon.entry = { ...mon.entry, shiny: true };
        return [];
      }
      case 'commonItem':
      case 'rareItem':
      case 'epicItem':
        this.member(choice.uid).item = reward.item;
        return [];
    }
  }

  private applyTraining(mon: TowerMon, change: TrainingChange): void {
    const after = train(change, { uid: mon.uid, speciesId: mon.speciesId, ivs: mon.entry.ivs, evs: mon.evs, nature: mon.nature });
    mon.entry = { ...mon.entry, ivs: after.ivs };
    mon.evs = after.evs;
    mon.nature = after.nature;
  }

  private equip(mon: TowerMon, move: string, replace: string | null): void {
    if (mon.moves.includes(move)) return;
    if (mon.moves.length < MOVES_PER_FIGHTER) mon.moves.push(move);
    else if (replace && mon.moves.includes(replace)) mon.moves[mon.moves.indexOf(replace)] = move;
  }

  recruit(offerId: string, releaseUid: string | null, at: number): void {
    if (this.status !== 'resting' || !this.offers.length) throw conflict('No hay nadie que reclutar ahora.');
    const offer = this.offers.find((candidate) => candidate.id === offerId);
    if (!offer) throw invalid('Esa oferta no existe.');
    if (this.party.length >= PARTY_LIMIT) {
      const released = this.party.findIndex((mon) => mon.uid === releaseUid);
      if (released === -1) throw invalid('Tu equipo está lleno: elige a quién dejar ir.');
      this.party.splice(released, 1);
    }
    const recruited = monFrom({ ...offer, level: Math.min(offer.level, levelCap(this.floor)) });
    this.learn(recruited);
    this.party.push(recruited);
    this.offers = [];
    this.updatedAt = at;
  }

  release(uid: string, at: number): void {
    this.assertEditable();
    if (this.party.length <= 1) throw invalid('Tu equipo no puede quedar vacío.');
    this.party.splice(this.party.indexOf(this.member(uid)), 1);
    this.updatedAt = at;
  }

  edit(uid: string, change: { moves?: string[]; ability?: string | null }, at: number): void {
    this.assertEditable();
    const mon = this.member(uid);
    const moves = change.moves && [...new Set(change.moves)];
    if (moves && (!moves.length || moves.length > MOVES_PER_FIGHTER || moves.some((id) => !mon.known.includes(id)))) throw invalid('Elige entre 1 y 4 movimientos que conozca.');
    if (change.ability && !mon.abilities.includes(change.ability)) throw invalid('Esa habilidad no la tiene desbloqueada.');
    if (moves) mon.moves = moves;
    if (change.ability) mon.ability = change.ability;
    this.updatedAt = at;
  }

  holdEvolution(uid: string, at: number): void {
    this.assertEditable();
    const mon = this.member(uid);
    const phase = this.phase;
    const growth = phase.status === 'resting' ? phase.lastResult.growth.find((entry) => entry.uid === uid && entry.toSpecies !== entry.fromSpecies) : undefined;
    if (growth) {
      if (mon.speciesId !== growth.toSpecies) throw conflict('Su evolución ya cambió.');
      mon.speciesId = growth.fromSpecies;
      this.settleForm(mon, growth.toSpecies);
      growth.toSpecies = growth.fromSpecies;
    } else if (!canEvolveFurther(mon)) throw invalid('Ese Pokémon ya no evoluciona.');
    mon.heldAt = mon.level;
    this.updatedAt = at;
  }

  allowEvolution(uid: string, at: number): Growth {
    this.assertEditable();
    const mon = this.member(uid);
    if (mon.heldAt == null) throw invalid('Ese Pokémon no tiene su evolución detenida.');
    mon.heldAt = null;
    const growth = this.grow(mon, mon.exp);
    const phase = this.phase;
    if (phase.status === 'resting' && growth.toSpecies !== growth.fromSpecies)
      this.phase = { ...phase, lastResult: { ...phase.lastResult, growth: [...phase.lastResult.growth.filter((entry) => entry.uid !== uid), growth] } };
    this.updatedAt = at;
    return growth;
  }

  declineRecruits(at: number): void {
    const phase = this.phase;
    if (phase.status !== 'resting' || !this.offers.length) throw conflict('No hay nadie que reclutar ahora.');
    this.offers = [];
    this.picks += 1;
    if (this.rewards.length < this.picks) {
      const floor = this.floorAt(this.floor - 1, phase.lastResult.room ?? null);
      const fresh = restRewards(this.rewardTargets(), this.restContext(floor, { recruitable: false }), rng(`${this.seed}:instead:${this.floor}`));
      const kinds = new Set(this.rewards.map((reward) => reward.kind));
      this.offerRewards(floor, [...this.rewards, ...fresh.filter((reward) => !kinds.has(reward.kind)).map((reward) => ({ ...reward, id: `${reward.id}:i` }))]);
    }
    this.updatedAt = at;
  }

  moveOn(at: number): void {
    const phase = this.phase;
    if (phase.status !== 'resting') throw conflict('Ya estás listo para subir.');
    this.rewards = [];
    this.offers = [];
    this.picks = 0;
    this.phase = { status: 'climbing', room: null, challengeId: null, lastResult: phase.lastResult };
    this.rollFloor(at);
    this.updatedAt = at;
  }

  abandon(at: number): void {
    if (!this.open) throw conflict('Esta subida ya terminó.');
    this.phase = { status: 'abandoned', room: this.room, lastResult: this.lastResult, finishedAt: at };
    this.updatedAt = at;
  }
}
