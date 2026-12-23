import { abilityOptions, distinctSpecies, genderFor, NATURE_NAMES, swappableForms, usableAbility } from '../../catalog/domain/creatures.js';
import { MAX_EV, MAX_EV_TOTAL, validEvs } from '../../../shared/stat-formula.js';
import { validMoveset, MOVES_PER_FIGHTER } from '../../combat/domain/fighter.js';
import type { Ivs, RosterEntry } from '../../catalog/domain/roster-entry.js';
import { collectible, uniqueSpecies, uniqueVariants, variantKey } from '../../catalog/domain/variant.js';
import { PARTY_SIZE } from '../../combat/domain/team-preview.js';
import { conflict, forbidden, invalid, notFound } from '../../shared/domain/errors.js';
import { isShopTrainer, isTrainerSprite, STARTER_SPRITES, trainerSpriteFor } from '../../catalog/domain/trainer-sprites.js';
import { DEFAULT_BALL, isFreeItem, paidItemId, shopItem, shopItemOf, type ShopItem } from '../../catalog/domain/shop.js';
import { carryChosen, type ParsedSave } from './save-file.js';
import { recycledTokens, recycleReward, withoutReturned, type Duplicate, type RecycledRecord } from './recycling.js';

export interface TrainerState {
  id: string;
  name: string;
  tokenHash: string;
  passwordHash?: string;
  github?: GithubIdentity;
  sessions?: TrainerSession[];
  roster: RosterEntry[];
  team: string[];
  preferred?: string[];
  wins: number;
  losses: number;
  totalTokens: number;
  createdAt: number;
  updatedAt?: number;
  lastSeen?: number;
  avatar?: string;
  shopBaseline?: number;
  shopSpent?: number;
  owned?: string[];
  equipped?: Equipped;
  duplicates?: Duplicate[];
  recycled?: RecycledRecord[];
}

export interface GithubIdentity {
  id: number;
  login: string;
}

export interface TrainerSession {
  tokenHash: string;
  openedAt: number;
}

export const MAX_SESSIONS = 10;

export const SHOP_TRAINER_NOT_BOUGHT = 'Ese entrenador se compra en tu perfil.';

export const EQUIP_KINDS = ['ball', 'window', 'frame'] as const;
export type EquipKind = (typeof EQUIP_KINDS)[number];
export type Equipped = Partial<Record<EquipKind, string>>;

const RARITY_RANK = { legendary: 3, rare: 2, uncommon: 1, common: 0 } as const;

export function withValidChoices(entry: RosterEntry): RosterEntry {
  const valid = { ...entry };
  if (valid.moveset && !validMoveset(valid, valid.moveset)) delete valid.moveset;
  if (valid.abilityChoice && (!abilityOptions(valid).some((option) => option.key === valid.abilityChoice) || !usableAbility(valid.abilityChoice))) delete valid.abilityChoice;
  return valid;
}

const KEPT_ON_IMPORT = ['nickname', 'moveset', 'abilityChoice', 'natureChoice', 'formChoice', 'evs'] as const;

function withChoicesOf(before: RosterEntry, entry: RosterEntry): RosterEntry {
  const merged: RosterEntry = { ...entry, nickname: before.nickname, moveset: before.moveset, abilityChoice: before.abilityChoice, natureChoice: before.natureChoice, formChoice: before.formChoice, evs: before.evs };
  for (const field of KEPT_ON_IMPORT) if (merged[field] === undefined) delete merged[field];
  return merged;
}

function inChosenForms(roster: RosterEntry[]): RosterEntry[] {
  const taken = new Set(roster.map(variantKey));
  return roster.map((entry) => {
    if (!entry.formChoice || entry.formChoice === entry.finalID) return entry;
    const { formChoice, ...inSavedForm } = entry;
    const chosen = { ...entry, finalID: formChoice };
    if (!swappableForms(entry.finalID).includes(formChoice) || taken.has(variantKey(chosen))) return inSavedForm;
    taken.add(variantKey(chosen));
    return chosen;
  });
}

export function cleanName(raw: string, max = 24): string {
  return raw
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '')
    .trim()
    .slice(0, max);
}

export function nameKey(name: string): string {
  return cleanName(name).normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('es');
}

function defaultParty(roster: RosterEntry[]): RosterEntry[] {
  const best = [...collectible(roster)].sort((a, b) => b.level - a.level || RARITY_RANK[b.rarity] - RARITY_RANK[a.rarity] || (b.shiny ? 1 : 0) - (a.shiny ? 1 : 0));
  return uniqueSpecies(best).slice(0, PARTY_SIZE);
}

function defaultTeam(roster: RosterEntry[]): string[] {
  return defaultParty(roster).map((e) => e.id);
}

export class Trainer implements TrainerState {
  id: string;
  name: string;
  tokenHash: string;
  passwordHash?: string;
  github?: GithubIdentity;
  sessions?: TrainerSession[];
  roster: RosterEntry[];
  team: string[];
  preferred: string[];
  wins: number;
  losses: number;
  totalTokens: number;
  createdAt: number;
  updatedAt?: number;
  lastSeen?: number;
  avatar?: string;
  shopBaseline?: number;
  shopSpent?: number;
  owned?: string[];
  equipped?: Equipped;
  duplicates?: Duplicate[];
  recycled?: RecycledRecord[];

  private constructor(state: TrainerState) {
    this.id = state.id;
    this.name = state.name;
    this.tokenHash = state.tokenHash;
    this.passwordHash = state.passwordHash;
    this.github = state.github;
    this.sessions = state.sessions;
    this.roster = state.roster;
    this.team = state.team;
    this.preferred = state.preferred ?? [];
    this.wins = state.wins;
    this.losses = state.losses;
    this.totalTokens = state.totalTokens;
    this.createdAt = state.createdAt;
    this.updatedAt = state.updatedAt;
    this.lastSeen = state.lastSeen;
    this.avatar = state.avatar;
    this.shopBaseline = state.shopBaseline;
    this.shopSpent = state.shopSpent;
    this.owned = state.owned;
    this.equipped = state.equipped;
    this.duplicates = state.duplicates;
    this.recycled = state.recycled;
  }

  static restore(state: TrainerState): Trainer {
    return new Trainer(state);
  }

  static register({ id, name, tokenHash, passwordHash, at }: { id: string; name: string; tokenHash: string; passwordHash: string; at: number }): Trainer {
    return new Trainer({ id, name, tokenHash, passwordHash, roster: [], team: [], wins: 0, losses: 0, totalTokens: 0, createdAt: at, lastSeen: at });
  }

  get hasPassword(): boolean {
    return !!this.passwordHash;
  }

  get canSignInElsewhere(): boolean {
    return this.hasPassword || !!this.github;
  }

  get sessionHashes(): string[] {
    return [this.tokenHash, ...(this.sessions ?? []).map((session) => session.tokenHash)];
  }

  setPassword(passwordHash: string): void {
    this.passwordHash = passwordHash;
  }

  linkGithub(identity: GithubIdentity): void {
    if (this.github && this.github.id !== identity.id) throw conflict(`Ya tienes vinculado GitHub @${this.github.login}. Desvincúlalo primero para vincular otro.`);
    this.github = { id: identity.id, login: identity.login };
  }

  unlinkGithub(): void {
    this.github = undefined;
  }

  openSession(tokenHash: string, at: number): void {
    this.sessions = [...(this.sessions ?? []), { tokenHash, openedAt: at }].slice(-MAX_SESSIONS);
  }

  closeSession(tokenHash: string, replacementHash: string): void {
    if (!this.canSignInElsewhere) throw conflict('Agrega una contraseña o vincula tu GitHub antes de cerrar sesión: sin eso no podrías volver a entrar.');
    if (tokenHash === this.tokenHash) this.tokenHash = replacementHash;
    else this.sessions = (this.sessions ?? []).filter((session) => session.tokenHash !== tokenHash);
  }

  get look(): string {
    return this.avatar ?? trainerSpriteFor(this.id, STARTER_SPRITES);
  }

  chooseAvatar(key: string): void {
    if (!isTrainerSprite(key)) throw invalid('Ese entrenador no existe.');
    if (isShopTrainer(key) && !this.owns(`trainer:${key}`) && key !== this.avatar) throw forbidden(SHOP_TRAINER_NOT_BOUGHT);
    this.avatar = key;
  }

  releaseShopLook(): boolean {
    if (!this.avatar || !isShopTrainer(this.avatar) || this.owns(`trainer:${this.avatar}`)) return false;
    this.avatar = trainerSpriteFor(`${this.id}:shop`, STARTER_SPRITES);
    return true;
  }

  refundRetired(prices: Readonly<Record<string, number>>): number {
    for (const kind of EQUIP_KINDS) if (this.equipped?.[kind] && paidItemId(`${kind}:${this.equipped[kind]}`) in prices) this.equip(kind, null);
    const kept = this.owned?.filter((id) => !(id in prices));
    const retired = this.owned?.filter((id) => id in prices) ?? [];
    if (!retired.length) return 0;
    const refund = retired.reduce((sum, id) => sum + prices[id], 0);
    this.owned = kept;
    this.shopSpent = Math.max(0, (this.shopSpent ?? 0) - refund);
    return refund;
  }

  renameTrainers(renames: Readonly<Record<string, string>>): boolean {
    const moved = (key: string) => renames[key] ?? key;
    const owned = [...new Set((this.owned ?? []).map((id) => (id.startsWith('trainer:') ? `trainer:${moved(id.slice('trainer:'.length))}` : id)))];
    const avatar = this.avatar && moved(this.avatar);
    const changed = owned.join() !== (this.owned ?? []).join() || avatar !== this.avatar;
    if (!changed) return false;
    if (this.owned) this.owned = owned;
    this.avatar = avatar;
    return true;
  }

  replaceLook(key: string | null): void {
    this.avatar = key ?? undefined;
  }

  get earned(): number {
    return Math.max(0, this.totalTokens - (this.shopBaseline ?? 0));
  }

  get recycledTokens(): number {
    return recycledTokens(this.recycled ?? []);
  }

  get balance(): number {
    return Math.max(0, this.earned + this.recycledTokens - (this.shopSpent ?? 0));
  }

  get recyclable(): Duplicate[] {
    const done = new Set(this.recycled?.map((record) => record.id));
    return (this.duplicates ?? []).filter((duplicate) => !done.has(duplicate.id));
  }

  topUpRecycled(): number {
    let added = 0;
    this.recycled = (this.recycled ?? []).map((record) => {
      const tokens = Math.max(record.tokens, recycleReward(record));
      added += tokens - record.tokens;
      return { ...record, tokens };
    });
    return added;
  }

  recycle(entryId: string, at: number): RecycledRecord {
    if (this.recycled?.some((record) => record.id === entryId)) throw conflict('Ese Pokémon ya pasó por la trituradora.');
    const duplicate = this.duplicates?.find((entry) => entry.id === entryId);
    if (!duplicate) throw notFound('Ese Pokémon no está entre tus repetidos.');
    const record: RecycledRecord = { id: duplicate.id, finalID: duplicate.finalID, rarity: duplicate.rarity, shiny: duplicate.shiny, gender: duplicate.gender, tokens: recycleReward(duplicate), at };
    this.recycled = [...(this.recycled ?? []), record];
    return record;
  }

  owns(itemId: string): boolean {
    const paid = paidItemId(itemId);
    return isFreeItem(paid) || (this.owned?.includes(paid) ?? false);
  }

  get ball(): string {
    return this.equipped?.ball ?? DEFAULT_BALL;
  }

  buy(itemId: string): ShopItem {
    const item = shopItem(itemId);
    if (!item) throw notFound('Ese artículo no existe.');
    if (this.owns(itemId)) throw conflict('Ya lo tienes.');
    if (item.recolorOf) throw conflict('Este recolor viene con su Ball original: compra esa.');
    if (this.balance < item.price) throw conflict('No te alcanzan los tokens.');
    this.owned = [...(this.owned ?? []), itemId];
    this.shopSpent = (this.shopSpent ?? 0) + item.price;
    return item;
  }

  equip(kind: EquipKind, key: string | null): void {
    if (key !== null) {
      const item = shopItemOf(kind, key);
      if (!item) throw notFound('Ese artículo no existe.');
      if (!this.owns(item.id)) throw forbidden('Primero cómpralo en tu perfil.');
    }
    const { [kind]: _, ...rest } = this.equipped ?? {};
    this.equipped = key === null ? rest : { ...rest, [kind]: key };
  }

  get collection(): RosterEntry[] {
    return collectible(this.roster);
  }

  get speciesCount(): number {
    return uniqueSpecies(this.collection).length;
  }

  get shinies(): number {
    return this.collection.filter((e) => e.shiny).length;
  }

  entry(entryId: string): RosterEntry {
    const entry = this.roster.find((x) => x.id === entryId);
    if (!entry) throw notFound('Ese Pokémon no está en tu colección.');
    return entry;
  }

  teamEntries(): RosterEntry[] {
    const byId = new Map(this.collection.map((e) => [e.id, e]));
    const team = uniqueSpecies(this.team.map((id) => byId.get(id)).filter((e): e is RosterEntry => !!e));
    return team.length ? team : defaultParty(this.roster);
  }

  teamSnapshot(): RosterEntry[] {
    return this.teamEntries().map((e) => ({ ...e }));
  }

  rename(name: string): void {
    const clean = cleanName(name);
    if (clean) this.name = clean;
  }

  importSave(parsed: ParsedSave, at: number): void {
    const previous = this.roster;
    const seen = new Set(this.collection.map(variantKey));
    const kept = new Map(previous.map((e) => [e.id, e]));
    this.duplicates = parsed.duplicates;
    this.recycled = this.recycled && withoutReturned(this.recycled, parsed.roster);
    const updated = parsed.roster.map((entry) => {
      const before = kept.get(entry.id);
      return before ? withChoicesOf(before, entry) : entry;
    });
    this.roster = inChosenForms(updated).map(withValidChoices);
    this.team = carryChosen(this.team, previous, this.roster);
    this.preferred = carryChosen(this.preferred, previous, this.roster);
    if (!this.team.length) this.team = defaultTeam(this.roster);
    this.wearColor(true, (shiny) => !seen.has(variantKey(shiny)));
    if (parsed.totalTokens < this.totalTokens) this.shopBaseline = (this.shopBaseline ?? 0) - (this.totalTokens - parsed.totalTokens);
    this.totalTokens = parsed.totalTokens;
    this.updatedAt = at;
  }

  chooseTeam(ids: string[]): void {
    const byId = new Map(this.collection.map((e) => [e.id, e]));
    const picked = [...new Set(ids)].flatMap((id) => byId.get(id) ?? []);
    const team = uniqueSpecies(picked)
      .map((e) => e.id)
      .slice(0, PARTY_SIZE);
    if (team.length) this.team = team;
  }

  prefer(entryId: string): void {
    this.preferEach([this.entry(entryId)]);
  }

  private preferEach(chosen: RosterEntry[]): void {
    const chosenOf = new Map(chosen.map((entry) => [distinctSpecies(entry.finalID), entry.id]));
    const replacement = new Map(this.roster.map((entry) => [entry.id, chosenOf.get(distinctSpecies(entry.finalID))]));
    this.preferred = [...chosenOf.values(), ...this.preferred.filter((id) => !replacement.get(id))];
    this.team = this.team.map((id) => replacement.get(id) ?? id);
  }

  private get shownEntries(): RosterEntry[] {
    const team = new Set(this.team);
    const preferred = new Set(this.preferred);
    const rank = (entry: RosterEntry) => (team.has(entry.id) ? 0 : preferred.has(entry.id) ? 1 : 2);
    return uniqueSpecies([...this.collection].sort((a, b) => rank(a) - rank(b) || a.finalID - b.finalID));
  }

  private wearColor(shiny: boolean, wearable: (entry: RosterEntry) => boolean): void {
    const inColor = this.collection.filter((entry) => entry.shiny === shiny && wearable(entry));
    const twins = this.shownEntries.flatMap((shown) => {
      const sameForm = shown.shiny === shiny ? [] : inColor.filter((entry) => entry.finalID === shown.finalID);
      return sameForm.find((entry) => genderFor(entry) === genderFor(shown)) ?? sameForm[0] ?? [];
    });
    this.preferEach(twins);
  }

  showAllShiny(shiny: boolean): void {
    const inColor = this.collection.filter((entry) => entry.shiny === shiny);
    const forms = new Set(inColor.map((entry) => entry.finalID));
    const swappable = inColor.filter((entry) => swappableForms(entry.finalID).length);
    for (const shown of this.shownEntries) {
      if (shown.shiny === shiny || forms.has(shown.finalID)) continue;
      const swapped = swappable.find((entry) => swappableForms(entry.finalID).includes(shown.finalID));
      if (swapped) this.swapForm(swapped.id, shown.finalID);
    }
    this.wearColor(shiny, () => true);
  }

  formsFor(entry: RosterEntry): number[] {
    const forms = swappableForms(entry.finalID);
    if (!forms.length) return [];
    const owned = new Set(this.roster.map(variantKey));
    return forms.filter((form) => !owned.has(variantKey({ ...entry, finalID: form })));
  }

  swapForm(entryId: string, form: number): void {
    const entry = this.entry(entryId);
    if (!this.formsFor(entry).includes(form)) throw invalid('Ese Pokémon no puede cambiar a esa forma, o ya la tienes.');
    const swapped = withValidChoices({ ...entry, finalID: form, formChoice: form });
    this.roster = this.roster.map((candidate) => (candidate.id === entryId ? swapped : candidate));
    this.prefer(entryId);
  }

  setNickname(entryId: string, name: string): void {
    const entry = this.roster.find((x) => x.id === entryId);
    if (!entry) return;
    const clean = cleanName(name, 16);
    if (clean) entry.nickname = clean;
    else delete entry.nickname;
  }

  chooseMoves(entryId: string, moves: string[]): void {
    const entry = this.entry(entryId);
    if (!validMoveset(entry, moves)) throw invalid(`Elige entre 1 y ${MOVES_PER_FIGHTER} movimientos distintos que conozca.`);
    entry.moveset = [...moves];
  }

  chooseAbility(entryId: string, ability: string): void {
    const entry = this.entry(entryId);
    if (!abilityOptions(entry).some((a) => a.key === ability)) throw invalid('Esa habilidad no es de su especie.');
    if (!usableAbility(ability)) throw invalid('Esa habilidad no tiene efecto en Token Clash.');
    entry.abilityChoice = ability;
  }

  chooseNature(entryId: string, nature: string): void {
    const entry = this.entry(entryId);
    if (!NATURE_NAMES.has(nature)) throw invalid('Esa naturaleza no existe.');
    entry.natureChoice = nature;
  }

  chooseEvs(entryId: string, evs: Ivs): void {
    const entry = this.entry(entryId);
    if (!validEvs(evs)) throw invalid(`Cada EV va de 0 a ${MAX_EV} y entre todos suman como mucho ${MAX_EV_TOTAL}.`);
    entry.evs = { ...evs };
  }

  touch(at: number): void {
    this.updatedAt = at;
  }

  recordWin(): void {
    this.wins += 1;
  }

  recordLoss(): void {
    this.losses += 1;
  }

  dropRepeatedSpecies(): boolean {
    const roster = uniqueVariants(this.roster);
    const team = carryChosen(this.team, this.roster, roster);
    if (roster.length === this.roster.length && team.join() === this.team.join()) return false;
    this.team = team;
    this.preferred = carryChosen(this.preferred, this.roster, roster);
    this.roster = roster;
    if (!this.team.length) this.team = defaultTeam(roster);
    return true;
  }
}
