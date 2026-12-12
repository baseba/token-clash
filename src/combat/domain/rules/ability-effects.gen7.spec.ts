import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, submit } from '../battle.js';
import type { BattleFighter } from '../battle-types.js';
import { fighterAt } from '../engine/state.js';

const NEUTRAL = 'run-away';
let entryCount = 0;
const pokemon = (finalID: number, moves: string[] = ['splash'], abilityChoice: string | null = null): any => ({
  id: `gen7-${entryCount++}`,
  finalID,
  baseID: finalID,
  rarity: 'rare',
  level: 50,
  ivs: PERFECT_IVS,
  abilityChoice,
  learned: moves,
  moveset: moves,
});

function battleOf(ours: any, theirs: any): BattleState {
  return createBattle({ id: 'gen7', random: () => 0.5, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
}

const activeOn = (battle: BattleState, side: number) => fighterAt(battle, { side, slot: 0 });

function grant(fighter: BattleFighter, ability: string): void {
  fighter.ability = ability;
  fighter.baseAbility = ability;
}

function duelWith(ourAbility: string, ourMoves: string[], theirAbility: string, theirMoves: string[] = ['splash']): BattleState {
  const battle = battleOf(pokemon(143, ourMoves), pokemon(143, theirMoves));
  grant(activeOn(battle, 0), ourAbility);
  grant(activeOn(battle, 1), theirAbility);
  return battle;
}

function use(battle: BattleState, side: number, key: string): Action {
  const moveIndex = activeOn(battle, side).moves.findIndex((known) => known.key === key);
  assert.ok(moveIndex >= 0, `side ${side} does not know ${key}`);
  return { type: 'move', move: moveIndex };
}

function play(battle: BattleState, ours: Action | string, theirs: Action | string = 'splash'): BattleEvent[] {
  submit(battle, 0, typeof ours === 'string' ? use(battle, 0, ours) : ours);
  return submit(battle, 1, typeof theirs === 'string' ? use(battle, 1, theirs) : theirs) ?? [];
}

const eventsOn = (events: BattleEvent[], type: BattleEvent['type'], side: number): any[] => events.filter((event: any) => event.type === type && event.side === side);
const notesOn = (events: BattleEvent[], side: number) => eventsOn(events, 'ability', side).map((event) => event.note);
const firstMover = (events: BattleEvent[]) => events.find((event) => event.type === 'move')?.side;
const damageTo = (events: BattleEvent[], side: number) => eventsOn(events, 'damage', side).reduce((sum, event) => sum + event.amount, 0);
const effectivenessOn = (events: BattleEvent[], side: number) => eventsOn(events, 'damage', side).map((event) => event.eff);

test('Stakeout doubles the damage against a foe that switched in this turn', () => {
  const tackleAfter = (foeSwitches: boolean) => {
    const battle = battleOf(pokemon(143, ['splash', 'tackle']), [pokemon(143), pokemon(143)]);
    grant(activeOn(battle, 0), 'stakeout');
    play(battle, 'splash');
    return damageTo(play(battle, 'tackle', foeSwitches ? { type: 'switch', to: 1 } : 'splash'), 1);
  };
  const [switchedIn, stayed] = [tackleAfter(true), tackleAfter(false)];
  assert.ok(switchedIn > stayed * 1.8, `${switchedIn} against ${stayed}`);
});

test('Water Bubble keeps the holder from being burned, but not paralyzed', () => {
  const burning = duelWith('water-bubble', ['splash'], NEUTRAL, ['will-o-wisp']);
  play(burning, 'splash', 'will-o-wisp');
  assert.equal(activeOn(burning, 0).status, null);

  const paralyzing = duelWith('water-bubble', ['splash'], NEUTRAL, ['thunder-wave']);
  play(paralyzing, 'splash', 'thunder-wave');
  assert.equal(activeOn(paralyzing, 0).status?.kind, 'par');
});

test('Water Bubble halves the Fire damage it takes and doubles the power of its Water moves', () => {
  const takes = (ability: string, move: string) => damageTo(play(duelWith(ability, ['splash'], NEUTRAL, [move]), 'splash', move), 0);
  const deals = (ability: string, move: string) => damageTo(play(duelWith(ability, [move], NEUTRAL), move), 1);
  const [shieldedFromFire, burnedByFire] = [takes('water-bubble', 'flamethrower'), takes(NEUTRAL, 'flamethrower')];
  assert.ok(shieldedFromFire < burnedByFire * 0.6, `${shieldedFromFire} against ${burnedByFire}`);
  assert.equal(takes('water-bubble', 'tackle'), takes(NEUTRAL, 'tackle'));
  const [bubbled, plain] = [deals('water-bubble', 'water-gun'), deals(NEUTRAL, 'water-gun')];
  assert.ok(bubbled > plain * 1.8, `${bubbled} against ${plain}`);
  assert.equal(deals('water-bubble', 'tackle'), deals(NEUTRAL, 'tackle'));
});

test('Steelworker powers up Steel moves', () => {
  const ironHead = (ability: string) => damageTo(play(duelWith(ability, ['iron-head'], NEUTRAL), 'iron-head'), 1);
  const [worked, plain] = [ironHead('steelworker'), ironHead(NEUTRAL)];
  assert.ok(worked > plain * 1.4, `${worked} against ${plain}`);
});

test('Berserk raises Sp. Atk, and says so, when a hit drops the holder to half HP or less', () => {
  const battle = duelWith('berserk', ['splash'], NEUTRAL, ['tackle']);
  const holder = activeOn(battle, 0);
  holder.hp = Math.floor(holder.stats.hp / 2) + 1;
  const events = play(battle, 'splash', 'tackle');
  assert.ok(holder.hp <= holder.stats.hp / 2);
  assert.equal(holder.boosts.satk, 1);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Berserk does nothing for a hit that leaves the holder above half HP', () => {
  const battle = duelWith('berserk', ['splash'], NEUTRAL, ['tackle']);
  play(battle, 'splash', 'tackle');
  assert.equal(activeOn(battle, 0).boosts.satk, 0);
});

test('Screen Cleaner says so only when it removes screens as it enters', () => {
  const entering = (screened: boolean) => {
    const battle = battleOf([pokemon(143), pokemon(143)], pokemon(143));
    grant(battle.sides[0].team[1], 'screen-cleaner');
    if (screened) battle.sides[1].screens = { reflect: 5 };
    const events = play(battle, { type: 'switch', to: 1 });
    return { battle, events };
  };
  const cleaned = entering(true);
  assert.deepEqual(cleaned.battle.sides[1].screens, {});
  assert.equal(eventsOn(cleaned.events, 'ability', 0).length, 1);
  assert.deepEqual(eventsOn(entering(false).events, 'ability', 0), []);
});

test('Liquid Voice leaves a move without sound as it is', () => {
  const battle = battleOf(pokemon(143, ['tackle']), pokemon(76));
  grant(activeOn(battle, 0), 'liquid-voice');
  assert.deepEqual(effectivenessOn(play(battle, 'tackle'), 1), [0.5]);
});

test('Triage gives no priority to a move that does not heal', () => {
  const battle = battleOf(pokemon(143, ['tackle']), pokemon(135));
  grant(activeOn(battle, 0), 'triage');
  assert.equal(firstMover(play(battle, 'tackle')), 1);
});

test('Galvanize turns Normal moves into Electric moves', () => {
  const battle = battleOf(pokemon(143, ['hyper-voice']), pokemon(7));
  grant(activeOn(battle, 0), 'galvanize');
  assert.deepEqual(effectivenessOn(play(battle, 'hyper-voice'), 1), [2]);
});

test('Galvanize also turns a Normal status move Electric, so Volt Absorb takes it in', () => {
  const battle = duelWith('galvanize', ['growl'], 'volt-absorb');
  const events = play(battle, 'growl');
  assert.equal(activeOn(battle, 1).boosts.atk, 0);
  assert.equal(eventsOn(events, 'ability', 1).length, 1);
  assert.equal(eventsOn(events, 'move', 0)[0].moveType, 'electric');
});

test('Schooling turns Wishiwashi into its School form as it enters, and only once', () => {
  const battle = battleOf(pokemon(746), pokemon(143));
  const wishiwashi = activeOn(battle, 0);
  assert.deepEqual(notesOn(battle.intro, 0), ['formSchool']);
  assert.equal(wishiwashi.form, 'wishiwashi-school');
  const firstTurn = play(battle, 'splash');
  assert.deepEqual(notesOn(firstTurn, 0), []);
  assert.deepEqual(eventsOn(firstTurn, 'form', 0), []);
});

function wishiwashiWithHpInQuarters(): BattleState {
  for (let battleLevel = 50; battleLevel < 60; battleLevel++) {
    const battle = battleOf({ ...pokemon(746), battleLevel }, pokemon(143));
    if (activeOn(battle, 0).stats.hp % 4 === 0) return battle;
  }
  assert.fail('no level from 50 to 59 gives Wishiwashi an HP total in quarters');
}

test('Schooling turns Wishiwashi back to its Solo form at a quarter of its HP, and only once', () => {
  const battle = wishiwashiWithHpInQuarters();
  const wishiwashi = activeOn(battle, 0);
  wishiwashi.hp = wishiwashi.stats.hp / 4;
  assert.deepEqual(notesOn(play(battle, 'splash'), 0), ['formSolo']);
  assert.equal(wishiwashi.form, null);
  const nextTurn = play(battle, 'splash');
  assert.deepEqual(notesOn(nextTurn, 0), []);
  assert.deepEqual(eventsOn(nextTurn, 'form', 0), []);
});

test('Schooling needs Wishiwashi to be at least level 20', () => {
  const levelTwenty = battleOf({ ...pokemon(746), battleLevel: 20 }, pokemon(143));
  assert.equal(activeOn(levelTwenty, 0).form, 'wishiwashi-school');
  const levelNineteen = battleOf({ ...pokemon(746), battleLevel: 19 }, pokemon(143));
  assert.equal(activeOn(levelNineteen, 0).form, null);
});

for (const [speciesId, ability] of [
  [746, 'schooling'],
  [718, 'power-construct'],
] as const) {
  test(`${ability} leaves the form alone when Bad Dreams knocks the holder out at the end of the turn`, () => {
    const battle = battleOf(pokemon(speciesId), pokemon(491));
    const sleeper = activeOn(battle, 0);
    grant(sleeper, ability);
    sleeper.status = { kind: 'slp', turns: 3 };
    sleeper.hp = 1;
    const events = play(battle, 'splash');
    assert.equal(sleeper.hp, 0);
    assert.deepEqual(notesOn(events, 0), []);
    assert.deepEqual(eventsOn(events, 'form', 0), []);
  });
}

test('Schooling leaves another Pokémon in its own form', () => {
  const battle = duelWith('schooling', ['splash'], NEUTRAL);
  const events = play(battle, 'splash');
  assert.deepEqual(eventsOn(events, 'form', 0), []);
  assert.equal(activeOn(battle, 0).form, null);
});

function mimikyuAgainst(foeAbility: string | null): BattleState {
  const battle = battleOf([pokemon(778), pokemon(143)], pokemon(143, ['crunch', 'splash']));
  if (foeAbility) grant(activeOn(battle, 1), foeAbility);
  return battle;
}

test('Disguise takes the first hit for Mimikyu, which loses an eighth of its HP', () => {
  const battle = mimikyuAgainst(null);
  const mimikyu = activeOn(battle, 0);
  const firstHit = play(battle, 'splash', 'crunch');
  assert.deepEqual(notesOn(firstHit, 0), ['disguise']);
  assert.equal(mimikyu.form, 'mimikyu-busted');
  assert.equal(mimikyu.stats.hp - mimikyu.hp, Math.floor(mimikyu.stats.hp / 8));

  const before = mimikyu.hp;
  const secondHit = play(battle, 'splash', 'crunch');
  assert.deepEqual(notesOn(secondHit, 0), []);
  assert.ok(before - mimikyu.hp > Math.floor(mimikyu.stats.hp / 8));
});

test('Disguise stays busted after Mimikyu leaves and comes back', () => {
  const battle = mimikyuAgainst(null);
  play(battle, 'splash', 'crunch');
  play(battle, { type: 'switch', to: 1 });
  play(battle, { type: 'switch', to: 0 });
  assert.equal(activeOn(battle, 0).form, 'mimikyu-busted');
});

test('Disguise gives way to Mold Breaker', () => {
  const battle = mimikyuAgainst('mold-breaker');
  const events = play(battle, 'splash', 'crunch');
  assert.deepEqual(notesOn(events, 0), []);
  assert.equal(activeOn(battle, 0).form, null);
});

test('Disguise does nothing for a Pokémon other than Mimikyu', () => {
  const battle = duelWith('disguise', ['splash'], NEUTRAL, ['crunch']);
  const snorlax = activeOn(battle, 0);
  const events = play(battle, 'splash', 'crunch');
  assert.deepEqual(notesOn(events, 0), []);
  assert.equal(snorlax.form, null);
  assert.ok(snorlax.stats.hp - snorlax.hp > Math.floor(snorlax.stats.hp / 8));
});

test('Disguise still takes a hit after a foe tries Gastro Acid on Mimikyu', () => {
  const battle = battleOf(pokemon(778), pokemon(143, ['gastro-acid', 'crunch']));
  play(battle, 'splash', 'gastro-acid');
  assert.deepEqual(notesOn(play(battle, 'splash', 'crunch'), 0), ['disguise']);
});

test('Comatose still lets Komala use Snore after a foe tries Gastro Acid on it', () => {
  const battle = battleOf(pokemon(775, ['snore']), pokemon(143, ['gastro-acid', 'splash']));
  play(battle, 'snore', 'gastro-acid');
  assert.ok(damageTo(play(battle, 'snore'), 1) > 0);
});

test('Trace copies neither Disguise nor Comatose', () => {
  for (const speciesId of [778, 775]) {
    const traced = battleOf(pokemon(speciesId), pokemon(282, ['splash'], 'trace'));
    assert.deepEqual(notesOn(traced.intro, 1), [], `#${speciesId}`);
  }
  const copied = battleOf(pokemon(143), pokemon(282, ['splash'], 'trace'));
  assert.deepEqual(notesOn(copied.intro, 1), ['trace']);
});

test('Comatose says so as Komala enters, and lets it use Snore as if asleep', () => {
  const battle = battleOf(pokemon(775, ['snore']), pokemon(143));
  assert.deepEqual(notesOn(battle.intro, 0), ['comatose']);
  assert.ok(damageTo(play(battle, 'snore'), 1) > 0);
});

test('Innards Out hurts the attacker that knocks it out by the HP it had left, and says so', () => {
  const battle = duelWith('innards-out', ['splash'], NEUTRAL, ['tackle']);
  activeOn(battle, 0).hp = 5;
  const events = play(battle, 'splash', 'tackle');
  assert.equal(activeOn(battle, 0).hp, 0);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
  assert.deepEqual(
    eventsOn(events, 'hurt', 1).map((event) => [event.amount, event.cause]),
    [[5, 'ability']],
  );
});

test('Innards Out answers a move of several hits with all the HP those hits took', () => {
  const battle = duelWith('innards-out', ['splash'], NEUTRAL, ['double-hit']);
  activeOn(battle, 0).hp = 70;
  const events = play(battle, 'splash', 'double-hit');
  assert.deepEqual(eventsOn(events, 'damage', 0).map((event) => event.amount), [64, 6]);
  assert.deepEqual(eventsOn(events, 'hurt', 1).map((event) => [event.amount, event.cause]), [[70, 'ability']]);
});

test('Innards Out counts only the last hit of Dragon Darts, whose hits can land on different foes', () => {
  const battle = duelWith('innards-out', ['splash'], NEUTRAL, ['dragon-darts']);
  activeOn(battle, 0).hp = 66;
  const events = play(battle, 'splash', 'dragon-darts');
  assert.deepEqual(eventsOn(events, 'damage', 0).map((event) => event.amount), [61, 5]);
  assert.deepEqual(eventsOn(events, 'hurt', 1).map((event) => [event.amount, event.cause]), [[5, 'ability']]);
});

test('Innards Out leaves out the damage its holder\'s substitute took', () => {
  const battle = duelWith('innards-out', ['splash'], NEUTRAL, ['double-hit']);
  activeOn(battle, 0).hp = 5;
  activeOn(battle, 0).volatiles.substitute = 1;
  const events = play(battle, 'splash', 'double-hit');
  assert.equal(activeOn(battle, 0).hp, 0);
  assert.deepEqual(eventsOn(events, 'hurt', 1).map((event) => [event.amount, event.cause]), [[5, 'ability']]);
});

test('Innards Out stays quiet while its holder survives the hit', () => {
  const battle = duelWith('innards-out', ['splash'], NEUTRAL, ['tackle']);
  const events = play(battle, 'splash', 'tackle');
  assert.ok(activeOn(battle, 0).hp > 0);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
  assert.deepEqual(eventsOn(events, 'hurt', 1), []);
});

test('Innards Out goes off before the recoil of the blow that knocked its holder out', () => {
  const battle = duelWith('innards-out', ['splash'], NEUTRAL, ['double-edge']);
  activeOn(battle, 0).hp = 5;
  activeOn(battle, 1).hp = 2;
  const events = play(battle, 'splash', 'double-edge');
  assert.equal(activeOn(battle, 1).hp, 0);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
  assert.deepEqual(eventsOn(events, 'hurt', 1).map((event) => [event.amount, event.cause]), [[2, 'ability']]);
});

test('Innards Out waits for a draining move to heal the attacker first', () => {
  const battle = duelWith('innards-out', ['splash'], NEUTRAL, ['giga-drain']);
  activeOn(battle, 0).hp = 5;
  activeOn(battle, 1).hp = 3;
  const events = play(battle, 'splash', 'giga-drain');
  assert.deepEqual(eventsOn(events, 'heal', 1).map((event) => event.amount), [3]);
  assert.deepEqual(eventsOn(events, 'hurt', 1).map((event) => [event.amount, event.cause]), [[5, 'ability']]);
  assert.equal(activeOn(battle, 1).hp, 1);
});

test('Innards Out hurts the attacker before Destiny Bond takes it down', () => {
  const battle = battleOf(pokemon(135, ['destiny-bond']), pokemon(143, ['tackle']));
  grant(activeOn(battle, 0), 'innards-out');
  activeOn(battle, 0).hp = 1;
  const events = play(battle, 'destiny-bond', 'tackle');
  assert.equal(activeOn(battle, 1).hp, 0);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
  assert.deepEqual(eventsOn(events, 'hurt', 1).map((event) => [event.amount, event.cause]), [[1, 'ability']]);
  assert.equal(eventsOn(events, 'destinyBond', 1).length, 1);
});

test('Innards Out leaves an attacker that another Innards Out already knocked out alone', () => {
  const battle = createBattle({
    id: 'gen7-doubles',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [pokemon(143, ['splash']), pokemon(143, ['splash'])] },
      { trainerId: 'b', name: 'Beto', entries: [pokemon(143, ['rock-slide']), pokemon(143, ['splash'])] },
    ],
  });
  const attacker = fighterAt(battle, { side: 1, slot: 0 });
  attacker.hp = 5;
  for (const slot of [0, 1]) {
    grant(fighterAt(battle, { side: 0, slot }), 'innards-out');
    fighterAt(battle, { side: 0, slot }).hp = 5;
  }
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  assert.deepEqual([0, 1].map((slot) => fighterAt(battle, { side: 0, slot }).hp), [0, 0]);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
  assert.deepEqual(eventsOn(events, 'hurt', 1).map((event) => [event.amount, event.cause]), [[5, 'ability']]);
});

function dancerFacing(foeMove: string): BattleState {
  const battle = battleOf(pokemon(143), pokemon(143, [foeMove]));
  grant(activeOn(battle, 0), 'dancer');
  play(battle, 'splash', foeMove);
  return battle;
}

test('Dancer copies a dance that raises the dancer\'s own stats', () => {
  assert.equal(activeOn(dancerFacing('swords-dance'), 0).boosts.atk, 2);
});

test('Dancer copies neither a dance aimed at a foe nor a move that is not a dance', () => {
  assert.equal(activeOn(dancerFacing('feather-dance'), 0).boosts.atk, -2);
  assert.equal(activeOn(dancerFacing('bulk-up'), 0).boosts.atk, 0);
});

test('Dancer does nothing after a dance that changes no stats', () => {
  const battle = battleOf(pokemon(143), [pokemon(143, ['lunar-dance']), pokemon(143)]);
  grant(activeOn(battle, 0), 'dancer');
  const events = play(battle, 'splash', 'lunar-dance');
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
  assert.deepEqual(eventsOn(events, 'boost', 0), []);
});
