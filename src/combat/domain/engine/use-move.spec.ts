import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState } from '../battle-types.js';
import { createBattle, submit } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';
import { moveData, STRUGGLE, STRUGGLE_MOVE } from '../moves.js';
import { failReason, lastResortReady, moveBlocked, useMove } from './use-move.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });
const duel = (mine: any, theirs: any, random: () => number = rng(1)) => createBattle({ id: 'use-move', random, sides: [{ trainerId: 'a', name: 'A', entries: [mine] }, { trainerId: 'b', name: 'B', entries: [theirs] }] });
const moveIndex = (battle: BattleState, sideIndex: number, key: string) => {
  const index = battle.sides[sideIndex].team[0].moves.findIndex((move) => move.key === key);
  assert.notEqual(index, -1, key);
  return index;
};
const playTurn = (battle: BattleState, mine: string, theirs: string, afterChoosing: () => void = () => {}): BattleEvent[] => {
  submit(battle, 0, { type: 'move', move: moveIndex(battle, 0, mine) });
  afterChoosing();
  return submit(battle, 1, { type: 'move', move: moveIndex(battle, 1, theirs) }) ?? [];
};
const failedFor = (events: BattleEvent[], reason: string) => events.some((event) => event.type === 'nothing' && event.side === 0 && event.reason === reason);
const damageTo = (events: BattleEvent[], sideIndex: number) => events.flatMap((event) => (event.type === 'damage' && event.side === sideIndex ? [event.amount] : []));

test('Burn Up fails if its user lost the Fire type after choosing it', () => {
  const battle = duel(mon('charizard', 6, ['burn-up']), mon('snorlax', 143, ['splash']));
  const charizard = battle.sides[0].team[0];
  assert.ok(failedFor(playTurn(battle, 'burn-up', 'splash', () => (charizard.types = ['flying'])), 'noType'));
});

test('Clangorous Soul fails if its user can no longer pay the HP it costs', () => {
  const battle = duel(mon('kommo-o', 784, ['clangorous-soul']), mon('snorlax', 143, ['splash']));
  const kommo = battle.sides[0].team[0];
  assert.ok(failedFor(playTurn(battle, 'clangorous-soul', 'splash', () => (kommo.hp = 10)), 'lowHp'));
  assert.equal(kommo.hp, 10);
});

test('Sleep Talk fails and says why if its user woke up after choosing it', () => {
  const battle = duel(mon('snorlax', 143, ['sleep-talk', 'tackle']), mon('rival', 143, ['splash']));
  const snorlax = battle.sides[0].team[0];
  snorlax.status = { kind: 'slp', turns: 3 };
  assert.ok(failedFor(playTurn(battle, 'sleep-talk', 'splash', () => (snorlax.status = null)), 'notAsleepSelf'));
});

test('Growth raises Attack and Special Attack by two stages under the sun', () => {
  const battle = duel(mon('venusaur', 3, ['growth']), mon('snorlax', 143, ['splash']));
  Object.assign(battle.field, { weather: 'sun', weatherTurns: 5 });
  playTurn(battle, 'growth', 'splash');
  const { atk, satk } = battle.sides[0].team[0].boosts;
  assert.deepEqual({ atk, satk }, { atk: 2, satk: 2 });
});

test('Magic Bounce sends a reflectable status move back to its user', () => {
  const battle = duel(mon('snorlax', 143, ['growl']), mon('espeon', 196, ['splash']));
  battle.sides[1].team[0].ability = 'magic-bounce';
  const events = playTurn(battle, 'growl', 'splash');
  assert.ok(events.some((event) => event.type === 'ability' && event.side === 1 && event.note === 'bounce'));
  assert.equal(battle.sides[0].team[0].boosts.atk, -1);
  assert.equal(battle.sides[1].team[0].boosts.atk, 0);
});

test('Me First uses the move the rival chose with half again its power', () => {
  const steady = () => 0.99;
  const copied = duel(mon('pikachu', 25, ['me-first']), mon('snorlax', 143, ['tackle']), steady);
  const sixtyPower = duel(mon('pikachu', 25, ['covet']), mon('snorlax', 143, ['tackle']), steady);
  const boosted = damageTo(playTurn(copied, 'me-first', 'tackle'), 1);
  assert.equal(boosted.length, 1);
  assert.deepEqual(boosted, damageTo(playTurn(sixtyPower, 'covet', 'tackle'), 1));
});

const fighterOf = (battle: BattleState, sideIndex: number) => battle.sides[sideIndex].team[0];
const useDirectly = (battle: BattleState, sideIndex: number, key: string): BattleEvent[] => {
  const fighter = fighterOf(battle, sideIndex);
  const moveSlot = moveIndex(battle, sideIndex, key);
  const before = battle.events.length;
  useMove(battle, fighter, { type: 'move', move: moveSlot }, fighter.moves[moveSlot].priority);
  return battle.events.slice(before);
};
const fixedRandom = (battle: BattleState, value: number) => {
  battle.random = () => value;
};
const announced = (events: BattleEvent[]) => {
  const event = events.find((candidate) => candidate.type === 'move');
  assert.ok(event?.type === 'move', 'the move was announced');
  return event;
};
const cantReason = (events: BattleEvent[]) => events.find((event) => event.type === 'cant')?.reason ?? null;
const knownMove = (key: string) => {
  const move = moveData(key);
  assert.ok(move, key);
  return move;
};

test('Synthesis, Morning Sun and Moonlight heal two thirds of the HP of their user under the sun, and Shore Up does in a sandstorm', () => {
  for (const [key, weather] of [['synthesis', 'sun'], ['morning-sun', 'sun'], ['moonlight', 'sun'], ['shore-up', 'sand']] as const) {
    const battle = duel(mon('venusaur', 3, [key]), mon('snorlax', 143, ['splash']));
    Object.assign(battle.field, { weather, weatherTurns: 5 });
    const user = fighterOf(battle, 0);
    user.hp = 1;
    useDirectly(battle, 0, key);
    assert.equal(user.hp, 1 + Math.floor((user.stats.hp * 2) / 3), key);
  }
});

test('Torment blocks repeating the last move but not another move or Struggle', () => {
  const battle = duel(mon('snorlax', 143, ['tackle', 'splash']), mon('rival', 143, ['splash']));
  const snorlax = fighterOf(battle, 0);
  Object.assign(snorlax.volatiles, { torment: true, lastMove: 'tackle' });
  assert.equal(moveBlocked(battle, snorlax, knownMove('tackle')), 'torment');
  assert.equal(moveBlocked(battle, snorlax, knownMove('splash')), null);
  snorlax.volatiles.lastMove = STRUGGLE.key;
  assert.equal(moveBlocked(battle, snorlax, STRUGGLE), null);
});

test('Heal Block stops a healing move even when its healing depends on the weather, and lets an attack through', () => {
  const battle = duel(mon('venusaur', 3, ['synthesis', 'tackle']), mon('snorlax', 143, ['splash']));
  const venusaur = fighterOf(battle, 0);
  venusaur.volatiles.healBlock = { turns: 5 };
  assert.equal(moveBlocked(battle, venusaur, knownMove('synthesis')), 'healBlock');
  assert.equal(moveBlocked(battle, venusaur, knownMove('tackle')), null);
});

test('Gravity blocks the moves that leave the ground and lets the rest through', () => {
  const battle = duel(mon('snorlax', 143, ['splash', 'tackle']), mon('rival', 143, ['splash']));
  battle.field.rooms.gravity = 5;
  const snorlax = fighterOf(battle, 0);
  assert.equal(moveBlocked(battle, snorlax, knownMove('splash')), 'gravity');
  assert.equal(moveBlocked(battle, snorlax, knownMove('tackle')), null);
});

test('Gigaton Hammer cannot be used twice in a row, while another move can', () => {
  const battle = duel(mon('tinkaton', 959, ['gigaton-hammer', 'tackle']), mon('snorlax', 143, ['splash']));
  const tinkaton = fighterOf(battle, 0);
  tinkaton.volatiles.lastMove = 'gigaton-hammer';
  assert.equal(moveBlocked(battle, tinkaton, knownMove('gigaton-hammer')), 'twice');
  tinkaton.volatiles.lastMove = 'tackle';
  assert.equal(moveBlocked(battle, tinkaton, knownMove('tackle')), null);
});

test('Last Resort is never ready for a fighter that knows no other move', () => {
  const battle = duel(mon('eevee', 133, ['last-resort']), mon('snorlax', 143, ['splash']));
  assert.equal(lastResortReady(fighterOf(battle, 0)), false);
});

test('Early Bird wakes its user one turn sooner', () => {
  const battle = duel(mon('doduo', 84, ['tackle']), mon('snorlax', 143, ['splash']));
  const doduo = fighterOf(battle, 0);
  doduo.ability = 'early-bird';
  doduo.status = { kind: 'slp', turns: 2 };
  const events = useDirectly(battle, 0, 'tackle');
  assert.equal(doduo.status, null);
  assert.ok(damageTo(events, 1).length > 0);
});

test('a sleeping fighter cannot use a move that does not work asleep', () => {
  const battle = duel(mon('snorlax', 143, ['tackle']), mon('rival', 143, ['splash']));
  fighterOf(battle, 0).status = { kind: 'slp', turns: 3 };
  const events = useDirectly(battle, 0, 'tackle');
  assert.equal(cantReason(events), 'slp');
  assert.deepEqual(damageTo(events, 1), []);
});

test('a frozen fighter stays frozen on a roll of one in five and thaws out below it', () => {
  const frozen = duel(mon('snorlax', 143, ['tackle']), mon('rival', 143, ['splash']));
  fighterOf(frozen, 0).status = { kind: 'frz', turns: 0 };
  fixedRandom(frozen, 0.2);
  assert.equal(cantReason(useDirectly(frozen, 0, 'tackle')), 'frz');

  const thawing = duel(mon('snorlax', 143, ['tackle']), mon('rival', 143, ['splash']));
  fighterOf(thawing, 0).status = { kind: 'frz', turns: 0 };
  fixedRandom(thawing, 0.1);
  const events = useDirectly(thawing, 0, 'tackle');
  assert.equal(fighterOf(thawing, 0).status, null);
  assert.ok(events.some((event) => event.type === 'cure' && event.side === 0 && event.status === 'frz'));
});

test('Steadfast raises Speed when its user flinches', () => {
  const battle = duel(mon('lucario', 448, ['tackle']), mon('snorlax', 143, ['splash']));
  const lucario = fighterOf(battle, 0);
  lucario.ability = 'steadfast';
  lucario.volatiles.flinch = true;
  assert.equal(cantReason(useDirectly(battle, 0, 'tackle')), 'flinch');
  assert.equal(lucario.boosts.spd, 1);
});

test('Truant makes its user loaf around every other turn', () => {
  const battle = duel(mon('slaking', 289, ['tackle']), mon('snorlax', 143, ['splash']));
  fighterOf(battle, 0).ability = 'truant';
  assert.equal(cantReason(useDirectly(battle, 0, 'tackle')), null);
  assert.equal(cantReason(useDirectly(battle, 0, 'tackle')), 'truant');
});

test('a confused fighter hurts itself only on a roll under one third', () => {
  const battle = duel(mon('snorlax', 143, ['tackle']), mon('rival', 143, ['splash']));
  fighterOf(battle, 0).volatiles.confusion = 3;
  fixedRandom(battle, 1 / 3);
  const events = useDirectly(battle, 0, 'tackle');
  assert.ok(!events.some((event) => event.type === 'hurt' && event.cause === 'confusion'));
  assert.ok(damageTo(events, 1).length > 0);
});

test('confusion damage grows with the Attack stage of its user and shrinks with its Defense stage', () => {
  const selfHit = (boosts: { atk?: number; def?: number }) => {
    const battle = duel(mon('snorlax', 143, ['tackle']), mon('rival', 143, ['splash']));
    const snorlax = fighterOf(battle, 0);
    snorlax.volatiles.confusion = 3;
    Object.assign(snorlax.boosts, boosts);
    fixedRandom(battle, 0);
    const hurt = useDirectly(battle, 0, 'tackle').find((event) => event.type === 'hurt' && event.cause === 'confusion');
    assert.ok(hurt?.type === 'hurt');
    return hurt.amount;
  };
  const plain = selfHit({});
  assert.ok(selfHit({ atk: 2 }) > plain);
  assert.ok(selfHit({ def: 2 }) < plain);
});

test('infatuation ends once the fighter that caused it is gone', () => {
  const battle = duel(mon('snorlax', 143, ['tackle']), mon('rival', 143, ['splash']));
  const snorlax = fighterOf(battle, 0);
  const rival = fighterOf(battle, 1);
  snorlax.volatiles.attract = rival;
  rival.hp = 0;
  fixedRandom(battle, 0);
  const events = useDirectly(battle, 0, 'tackle');
  assert.equal(snorlax.volatiles.attract, undefined);
  assert.ok(!events.some((event) => event.type === 'infatuated'));
  assert.equal(cantReason(events), null);
});

test('an infatuated fighter acts on a roll of one half and paralysis lets it act on a roll of one quarter', () => {
  const infatuated = duel(mon('snorlax', 143, ['tackle']), mon('rival', 143, ['splash']));
  fighterOf(infatuated, 0).volatiles.attract = fighterOf(infatuated, 1);
  fixedRandom(infatuated, 0.5);
  assert.equal(cantReason(useDirectly(infatuated, 0, 'tackle')), null);

  const paralyzed = duel(mon('snorlax', 143, ['tackle']), mon('rival', 143, ['splash']));
  fighterOf(paralyzed, 0).status = { kind: 'par', turns: 0 };
  fixedRandom(paralyzed, 0.25);
  assert.equal(cantReason(useDirectly(paralyzed, 0, 'tackle')), null);
});

test('the announced status move says what it does: heal, change the weather or terrain, raise a stat, or lower one', () => {
  const effectOf = (key: string) => {
    const battle = duel(mon('snorlax', 143, [key]), mon('rival', 143, ['splash']));
    fighterOf(battle, 0).hp = 1;
    const event = announced(useDirectly(battle, 0, key));
    assert.equal(event.kind, 'status');
    return { effect: event.effect, stat: 'stat' in event ? event.stat : undefined };
  };
  assert.deepEqual(effectOf('recover'), { effect: 'heal', stat: undefined });
  assert.deepEqual(effectOf('synthesis'), { effect: 'heal', stat: undefined });
  assert.deepEqual(effectOf('light-screen'), { effect: 'boost', stat: 'sdef' });
  assert.deepEqual(effectOf('reflect'), { effect: 'boost', stat: 'def' });
  assert.deepEqual(effectOf('shell-smash'), { effect: 'boost', stat: 'atk' });
  assert.deepEqual(effectOf('rest'), { effect: 'heal', stat: undefined });
  assert.deepEqual(effectOf('rain-dance'), { effect: 'weather', stat: undefined });
  assert.deepEqual(effectOf('electric-terrain'), { effect: 'weather', stat: undefined });
  assert.deepEqual(effectOf('swagger'), { effect: 'debuff', stat: undefined });
  assert.deepEqual(effectOf('growl'), { effect: 'debuff', stat: undefined });
});

test('Struggle spends no PP', () => {
  const battle = duel(mon('snorlax', 143, ['tackle']), mon('rival', 143, ['splash']));
  const snorlax = fighterOf(battle, 0);
  const before = { ...snorlax.pp };
  useMove(battle, snorlax, { type: 'move', move: STRUGGLE_MOVE }, 0);
  assert.deepEqual(snorlax.pp, before);
});

test('Weather Ball takes the type of the weather', () => {
  const expected = { sun: 'fire', harshsun: 'fire', rain: 'water', heavyrain: 'water', sand: 'rock', hail: 'ice', snow: 'ice' };
  for (const [weather, type] of Object.entries(expected)) {
    const battle = duel(mon('castform', 351, ['weather-ball']), mon('snorlax', 143, ['splash']));
    Object.assign(battle.field, { weather, weatherTurns: 5 });
    assert.equal(announced(useDirectly(battle, 0, 'weather-ball')).moveType, type, weather);
  }
});

test('Terrain Pulse takes the type of the terrain under a grounded user', () => {
  const expected = { electric: 'electric', grassy: 'grass', misty: 'fairy', psychic: 'psychic' };
  for (const [terrain, type] of Object.entries(expected)) {
    const battle = duel(mon('snorlax', 143, ['terrain-pulse']), mon('rival', 143, ['splash']));
    Object.assign(battle.field, { terrain, terrainTurns: 5 });
    assert.equal(announced(useDirectly(battle, 0, 'terrain-pulse')).moveType, type, terrain);
  }
});

test('Revelation Dance takes the current first type of its user', () => {
  const battle = duel(mon('charizard', 6, ['revelation-dance']), mon('snorlax', 143, ['splash']));
  fighterOf(battle, 0).types = ['water'];
  assert.equal(announced(useDirectly(battle, 0, 'revelation-dance')).moveType, 'water');
});

test('a Hidden Power called through Sleep Talk takes the type given by the nature of its user', () => {
  const battle = duel({ ...mon('snorlax', 143, ['sleep-talk', 'hidden-power']), natureChoice: 'brave' }, mon('rival', 143, ['splash']));
  fighterOf(battle, 0).status = { kind: 'slp', turns: 3 };
  const called = useDirectly(battle, 0, 'sleep-talk').find((event) => event.type === 'move' && event.called);
  assert.ok(called?.type === 'move');
  assert.equal(called.moveType, 'fire');
});

test('Photon Geyser hits physically only when the Attack of its user, counting its stage, beats its Special Attack', () => {
  const categoryWith = (stats: { atk: number; satk: number }, boosts: { atk?: number; satk?: number } = {}) => {
    const battle = duel(mon('necrozma', 800, ['photon-geyser']), mon('snorlax', 143, ['splash']));
    const necrozma = fighterOf(battle, 0);
    Object.assign(necrozma.stats, stats);
    Object.assign(necrozma.boosts, boosts);
    return announced(useDirectly(battle, 0, 'photon-geyser')).category;
  };
  assert.equal(categoryWith({ atk: 120, satk: 100 }), 'physical');
  assert.equal(categoryWith({ atk: 100, satk: 120 }), 'special');
  assert.equal(categoryWith({ atk: 100, satk: 100 }), 'special');
  assert.equal(categoryWith({ atk: 100, satk: 90 }, { atk: -1 }), 'special');
  assert.equal(categoryWith({ atk: 100, satk: 90 }, { satk: 1 }), 'special');
});

test('Fake Out fails after the first action of its user', () => {
  const battle = duel(mon('snorlax', 143, ['fake-out']), mon('rival', 143, ['splash']));
  assert.equal(failReason(battle, fighterOf(battle, 0), fighterOf(battle, 1), knownMove('fake-out'), false), 'notFirstTurn');
});

test('Thunderclap and Sucker Punch fail against a status move or a foe that already moved', () => {
  const battle = duel(mon('snorlax', 143, ['thunderclap', 'sucker-punch']), mon('rival', 143, ['splash', 'tackle']));
  const [user, foe] = [fighterOf(battle, 0), fighterOf(battle, 1)];
  battle.chosen.set(foe, knownMove('splash'));
  assert.equal(failReason(battle, user, foe, knownMove('thunderclap'), true), 'suckerPunch');
  battle.chosen.set(foe, knownMove('tackle'));
  assert.equal(failReason(battle, user, foe, knownMove('thunderclap'), true), null);
  battle.moved.add(foe);
  assert.equal(failReason(battle, user, foe, knownMove('sucker-punch'), true), 'suckerPunch');
});

test('Upper Hand works only against a foe about to use a priority attack', () => {
  const battle = duel(mon('lucario', 448, ['upper-hand']), mon('rival', 143, ['splash']));
  const [user, foe] = [fighterOf(battle, 0), fighterOf(battle, 1)];
  const upperHandAgainst = (key: string) => {
    battle.chosen.set(foe, knownMove(key));
    return failReason(battle, user, foe, knownMove('upper-hand'), true);
  };
  assert.equal(upperHandAgainst('quick-attack'), null);
  assert.equal(upperHandAgainst('protect'), 'upperHand');
  assert.equal(upperHandAgainst('tackle'), 'upperHand');
  battle.moved.add(foe);
  assert.equal(upperHandAgainst('quick-attack'), 'upperHand');
});

test('Poltergeist fails with no target', () => {
  const battle = duel(mon('gengar', 94, ['poltergeist']), mon('snorlax', 143, ['splash']));
  assert.equal(failReason(battle, fighterOf(battle, 0), null, knownMove('poltergeist'), true), 'noItem');
});

test('Shell Trap works only after its user took a physical hit this turn', () => {
  const battle = duel(mon('turtonator', 776, ['shell-trap']), mon('snorlax', 143, ['tackle']));
  const [user, foe] = [fighterOf(battle, 0), fighterOf(battle, 1)];
  assert.equal(failReason(battle, user, foe, knownMove('shell-trap'), true), 'shellTrap');
  user.turnHit = { by: foe, physical: true, special: false, amount: 10 };
  assert.equal(failReason(battle, user, foe, knownMove('shell-trap'), true), null);
});

test('Last Resort fails before its user used its other moves, and Snore fails awake', () => {
  const battle = duel(mon('eevee', 133, ['last-resort', 'snore']), mon('snorlax', 143, ['splash']));
  const [user, foe] = [fighterOf(battle, 0), fighterOf(battle, 1)];
  assert.equal(failReason(battle, user, foe, knownMove('last-resort'), true), 'lastResort');
  assert.equal(failReason(battle, user, foe, knownMove('snore'), true), 'notAsleepSelf');
});

test('Clangorous Soul fails when its user has exactly the HP it costs', () => {
  const battle = duel(mon('kommo-o', 784, ['clangorous-soul']), mon('snorlax', 143, ['splash']));
  const kommo = fighterOf(battle, 0);
  const move = knownMove('clangorous-soul');
  kommo.hp = Math.floor(kommo.stats.hp * (33 / 100));
  assert.equal(failReason(battle, kommo, fighterOf(battle, 1), move, true), 'lowHp');
  kommo.hp += 1;
  assert.equal(failReason(battle, kommo, fighterOf(battle, 1), move, true), null);
});

test('in doubles, Imprison, Snatch, Stealth Rock, Toxic Spikes and Tera Blast pay Pressure for a foe they do not aim at', () => {
  for (const key of ['imprison', 'snatch', 'stealth-rock', 'toxic-spikes', 'tera-blast']) {
    const battle = createBattle({
      id: 'pressure',
      slots: 2,
      random: () => 0.5,
      sides: [
        { trainerId: 'a', name: 'A', entries: [mon('user', 143, [key]), mon('ally', 143, ['splash'])] },
        { trainerId: 'b', name: 'B', entries: [mon('left', 143, ['splash']), mon('right', 143, ['splash'])] },
      ],
    });
    battle.sides[1].team[1].ability = 'pressure';
    const user = battle.sides[0].team[0];
    const before = user.pp[key];
    useMove(battle, user, { type: 'move', move: 0, aim: { side: 1, slot: 0 } }, user.moves[0].priority);
    assert.equal(before - user.pp[key], 2, key);
  }
});
