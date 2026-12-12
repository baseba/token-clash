import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState, MoveAction } from '../battle-types.js';
import { createBattle, validActions } from '../battle.js';
import { STRUGGLE, STRUGGLE_MOVE } from '../moves.js';
import { useMove } from './use-move.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });
const duel = (mine: any, theirs: any) =>
  createBattle({ id: 'use-move-perform', random: () => 0.5, sides: [{ trainerId: 'a', name: 'A', entries: [mine] }, { trainerId: 'b', name: 'B', entries: [theirs] }] });
const fighterOf = (battle: BattleState, sideIndex: number) => battle.sides[sideIndex].team[0];
const use = (battle: BattleState, sideIndex: number, key: string, action: Partial<MoveAction> = {}, fighter = fighterOf(battle, sideIndex)): BattleEvent[] => {
  const moveSlot = fighter.moves.findIndex((move) => move.key === key);
  assert.notEqual(moveSlot, -1, key);
  const before = battle.events.length;
  useMove(battle, fighter, { type: 'move', move: moveSlot, ...action }, fighter.moves[moveSlot].priority);
  return battle.events.slice(before);
};
const totalDamageTo = (events: BattleEvent[], sideIndex: number) => events.reduce((sum, event) => sum + (event.type === 'damage' && event.side === sideIndex ? event.amount : 0), 0);
const failedFor = (events: BattleEvent[], reason: string) => events.some((event) => event.type === 'nothing' && event.side === 0 && event.reason === reason);
const calledMove = (events: BattleEvent[]) => {
  const called = events.find((event) => event.type === 'move' && event.called);
  assert.ok(called?.type === 'move', 'a move was called');
  return called;
};
const announcedType = (events: BattleEvent[]) => {
  const announced = events.find((event) => event.type === 'move');
  assert.ok(announced?.type === 'move', 'the move was announced');
  return announced.moveType;
};
const putToSleep = (battle: BattleState) => {
  fighterOf(battle, 0).status = { kind: 'slp', turns: 5 };
};

test('Stomping Tantrum doubles its power after its user failed a move or a move it tried to call', () => {
  const tantrumDamage = (before: string | null) => {
    const battle = duel(mon('snorlax', 143, ['stomping-tantrum', 'snore', 'sleep-talk']), mon('rival', 143, ['splash']));
    if (before) use(battle, 0, before);
    return totalDamageTo(use(battle, 0, 'stomping-tantrum'), 1);
  };
  const plain = tantrumDamage(null);
  assert.ok(tantrumDamage('snore') > plain * 1.5);
  assert.ok(tantrumDamage('sleep-talk') > plain * 1.5);
});

test('Echoed Voice grows only while some fighter keeps using it turn after turn', () => {
  const echoes = (plan: [number, number, string][]) => {
    const battle = duel(mon('snorlax', 143, ['echoed-voice', 'tackle']), mon('rival', 143, ['echoed-voice', 'tackle']));
    return plan.map(([turn, sideIndex, key]) => {
      battle.turn = turn;
      return totalDamageTo(use(battle, sideIndex, key), 1 - sideIndex);
    });
  };
  const [first, second] = echoes([[1, 0, 'echoed-voice'], [2, 0, 'echoed-voice']]);
  assert.ok(second > first * 1.5);
  assert.equal(echoes([[1, 0, 'tackle'], [2, 0, 'echoed-voice']])[1], first);
  assert.equal(echoes([[1, 0, 'echoed-voice'], [3, 0, 'echoed-voice']])[1], first);
  const [, , mine, theirs] = echoes([[1, 0, 'echoed-voice'], [1, 1, 'echoed-voice'], [2, 0, 'echoed-voice'], [2, 1, 'echoed-voice']]);
  assert.equal(theirs, mine);
  assert.equal(mine, second);
});

test('a move called through Sleep Talk does not count as used for Last Resort', () => {
  const battle = duel(mon('eevee', 133, ['last-resort', 'sleep-talk', 'tackle']), mon('snorlax', 143, ['splash']));
  battle.random = () => 0.99;
  fighterOf(battle, 0).volatiles.usedMoves = new Set(['sleep-talk']);
  putToSleep(battle);
  assert.equal(calledMove(use(battle, 0, 'sleep-talk')).key, 'tackle');
  fighterOf(battle, 0).status = null;
  assert.ok(failedFor(use(battle, 0, 'last-resort'), 'lastResort'));
});

test('Copycat skips a move it cannot copy and copies the one before it', () => {
  const battle = duel(mon('snorlax', 143, ['copycat']), mon('rival', 143, ['tackle', 'detect']));
  use(battle, 1, 'tackle');
  use(battle, 1, 'detect');
  assert.equal(calledMove(use(battle, 0, 'copycat')).key, 'tackle');
});

test('Defense Curl doubles the power of a Rollout that follows it', () => {
  const rolloutDamage = (before: string | null) => {
    const battle = duel(mon('snorlax', 143, ['rollout', 'defense-curl', 'tackle']), mon('rival', 143, ['splash']));
    if (before) use(battle, 0, before);
    return totalDamageTo(use(battle, 0, 'rollout'), 1);
  };
  const plain = rolloutDamage(null);
  assert.ok(rolloutDamage('defense-curl') > plain * 1.5);
  assert.equal(rolloutDamage('tackle'), plain);
});

test('Pollen Puff aimed at its own side heals half the HP and does nothing to a healthy fighter', () => {
  const battle = duel(mon('ribombee', 743, ['pollen-puff']), mon('snorlax', 143, ['splash']));
  const ribombee = fighterOf(battle, 0);
  ribombee.hp = 1;
  use(battle, 0, 'pollen-puff', { target: 'self' });
  assert.equal(ribombee.hp, 1 + Math.floor(ribombee.stats.hp / 2));
  ribombee.hp = ribombee.stats.hp;
  assert.ok(use(battle, 0, 'pollen-puff', { target: 'self' }).some((event) => event.type === 'nothing' && event.side === 0));
});

test('Fury Cutter doubles its power on each hit in a row up to twice, and starts over after another move', () => {
  const battle = duel(mon('scizor', 212, ['fury-cutter', 'tackle']), mon('snorlax', 143, ['splash']));
  const snorlax = fighterOf(battle, 1);
  const hit = (key: string) => {
    snorlax.hp = snorlax.stats.hp;
    return totalDamageTo(use(battle, 0, key), 1);
  };
  const hits = [1, 2, 3, 4].map(() => hit('fury-cutter'));
  assert.ok(hits[1] > hits[0] * 1.5);
  assert.ok(hits[2] > hits[1] * 1.5);
  assert.equal(hits[3], hits[2]);
  hit('tackle');
  assert.equal(hit('fury-cutter'), hits[0]);
});

test('Aromatherapy and Heal Bell cure their user in singles whatever guards the foe', () => {
  const aromatherapy = duel(mon('roserade', 407, ['aromatherapy']), mon('snorlax', 143, ['splash']));
  const roserade = fighterOf(aromatherapy, 0);
  roserade.status = { kind: 'psn', turns: 0 };
  fighterOf(aromatherapy, 1).volatiles.substitute = 50;
  use(aromatherapy, 0, 'aromatherapy');
  assert.equal(roserade.status, null);

  const healBell = duel(mon('chansey', 113, ['heal-bell']), mon('snorlax', 143, ['splash']));
  const chansey = fighterOf(healBell, 0);
  chansey.status = { kind: 'psn', turns: 0 };
  fighterOf(healBell, 1).ability = 'soundproof';
  use(healBell, 0, 'heal-bell');
  assert.equal(chansey.status, null);
});

test('an Outrage that knocks out its own user on Rough Skin draws no more random numbers than a plain move', () => {
  const drawsFor = (key: string) => {
    const battle = duel(mon('dragonite', 149, [key]), mon('snorlax', 143, ['splash']));
    fighterOf(battle, 1).ability = 'rough-skin';
    fighterOf(battle, 0).hp = 1;
    let draws = 0;
    battle.random = () => {
      draws += 1;
      return 0.5;
    };
    use(battle, 0, key);
    assert.equal(fighterOf(battle, 0).hp, 0);
    return draws;
  };
  assert.equal(drawsFor('outrage'), drawsFor('dragon-claw'));
});

test('an Explosion user that its Life Orb knocks out is left for the end of the action to faint, like any other knocked-out fighter', () => {
  const battle = duel(mon('electrode', 101, ['explosion']), mon('snorlax', 143, ['splash']));
  const electrode = fighterOf(battle, 0);
  electrode.item = 'life-orb';
  electrode.hp = 1;
  const events = use(battle, 0, 'explosion');
  assert.ok(events.some((event) => event.type === 'hurt' && event.side === 0 && event.cause === 'item'));
  assert.equal(electrode.hp, 0);
  assert.ok(!events.some((event) => event.type === 'faint' && event.side === 0));
});

test('an Outrage called through Sleep Talk does not start a rampage, so the next Outrage runs its full length', () => {
  const battle = duel(mon('dragonite', 149, ['sleep-talk', 'outrage']), mon('steelix', 208, ['splash']));
  const dragonite = fighterOf(battle, 0);
  putToSleep(battle);
  assert.equal(calledMove(use(battle, 0, 'sleep-talk')).key, 'outrage');
  dragonite.status = null;
  use(battle, 0, 'outrage');
  use(battle, 0, 'outrage');
  assert.equal(dragonite.volatiles.confusion, undefined);
  use(battle, 0, 'outrage');
  assert.ok(dragonite.volatiles.confusion);
});

test('an Outrage that does not hit starts no rampage', () => {
  const battle = duel(mon('dragonite', 149, ['outrage', 'splash']), mon('clefairy', 35, ['splash']));
  const events = use(battle, 0, 'outrage');
  assert.ok(events.some((event) => event.type === 'immune'));
  assert.equal(validActions(battle, 0).length, 2);
});

const againstIceFace = (mine: any) => {
  const battle = duel(mine, mon('eiscue', 875, ['splash']));
  fighterOf(battle, 1).ability = 'ice-face';
  return battle;
};

test('an Outrage that Ice Face takes for no damage still starts a rampage', () => {
  const battle = againstIceFace(mon('dragonite', 149, ['outrage', 'splash']));
  assert.equal(totalDamageTo(use(battle, 0, 'outrage'), 1), 0);
  assert.equal(validActions(battle, 0).length, 1);
});

test('a Giga Impact that Ice Face takes for no damage still has to recharge', () => {
  const battle = againstIceFace(mon('snorlax', 143, ['giga-impact', 'splash']));
  assert.equal(totalDamageTo(use(battle, 0, 'giga-impact'), 1), 0);
  assert.equal(fighterOf(battle, 0).volatiles.mustRecharge, 0);
});

test('a Hyper Beam that an enduring foe at 1 HP takes for no damage still has to recharge', () => {
  const battle = duel(mon('snorlax', 143, ['hyper-beam', 'splash']), mon('rival', 143, ['splash']));
  const rival = fighterOf(battle, 1);
  rival.hp = 1;
  rival.volatiles.endure = battle.turn;
  assert.equal(totalDamageTo(use(battle, 0, 'hyper-beam'), 1), 0);
  assert.equal(rival.hp, 1);
  assert.equal(fighterOf(battle, 0).volatiles.mustRecharge, 0);
});

test('a Rollout that Ice Face takes for no damage keeps rolling', () => {
  const battle = againstIceFace(mon('snorlax', 143, ['rollout', 'splash']));
  assert.equal(totalDamageTo(use(battle, 0, 'rollout'), 1), 0);
  assert.deepEqual(fighterOf(battle, 0).volatiles.locked, { move: 0, kind: 'rollout', count: 1 });
});

test('a Fury Cutter that Ice Face takes for no damage still grows the next one', () => {
  const battle = againstIceFace(mon('scizor', 212, ['fury-cutter', 'splash']));
  assert.equal(totalDamageTo(use(battle, 0, 'fury-cutter'), 1), 0);
  assert.equal(fighterOf(battle, 0).volatiles.furyCutter, 1);
});

test('a hit that Ice Face takes for no damage is not a failed move for Stomping Tantrum', () => {
  const battle = againstIceFace(mon('snorlax', 143, ['tackle', 'stomping-tantrum']));
  assert.equal(totalDamageTo(use(battle, 0, 'tackle'), 1), 0);
  assert.equal(fighterOf(battle, 0).volatiles.lastFailed, false);
});

for (const [length, roll, tires] of [[2, 0.4, true], [3, 0.5, false]] as const) {
  test(`an Outrage of ${length} turns that stops hitting on its second turn ends there and ${tires ? 'confuses' : 'does not confuse'} its user`, () => {
    const battle = duel(mon('dragonite', 149, ['outrage', 'splash']), mon('snorlax', 143, ['splash']));
    battle.random = () => roll;
    use(battle, 0, 'outrage');
    assert.equal(validActions(battle, 0).length, 1);
    fighterOf(battle, 1).types = ['fairy'];
    use(battle, 0, 'outrage');
    assert.equal(!!fighterOf(battle, 0).volatiles.confusion, tires);
    assert.equal(validActions(battle, 0).length, 2);
  });
}

test('Memento makes its user faint', () => {
  const battle = duel(mon('snorlax', 143, ['memento']), mon('rival', 143, ['splash']));
  assert.ok(use(battle, 0, 'memento').some((event) => event.type === 'faint' && event.side === 0));
});

test('a move called through Sleep Talk keeps its flags, the ability of its user changes it and its typing adapts', () => {
  const roughSkin = duel(mon('snorlax', 143, ['sleep-talk', 'tackle']), mon('garchomp', 445, ['splash']));
  fighterOf(roughSkin, 1).ability = 'rough-skin';
  putToSleep(roughSkin);
  use(roughSkin, 0, 'sleep-talk');
  assert.ok(fighterOf(roughSkin, 0).hp < fighterOf(roughSkin, 0).stats.hp);

  const normalize = duel(mon('delcatty', 301, ['sleep-talk', 'ember']), mon('snorlax', 143, ['splash']));
  fighterOf(normalize, 0).ability = 'normalize';
  putToSleep(normalize);
  assert.equal(calledMove(use(normalize, 0, 'sleep-talk')).moveType, 'normal');

  const rain = duel(mon('castform', 351, ['sleep-talk', 'weather-ball']), mon('snorlax', 143, ['splash']));
  Object.assign(rain.field, { weather: 'rain', weatherTurns: 5 });
  putToSleep(rain);
  assert.equal(calledMove(use(rain, 0, 'sleep-talk')).moveType, 'water');
});

test('a Fake Out called through Sleep Talk fails even on the first action of its user', () => {
  const battle = duel(mon('snorlax', 143, ['sleep-talk', 'fake-out']), mon('rival', 143, ['splash']));
  putToSleep(battle);
  assert.ok(failedFor(use(battle, 0, 'sleep-talk'), 'notFirstTurn'));
});

test('Protect works again after its user used another move in between', () => {
  const battle = duel(mon('snorlax', 143, ['protect', 'tackle']), mon('rival', 143, ['splash']));
  battle.random = () => 0.99;
  const protects = (events: BattleEvent[]) => events.some((event) => event.type === 'protect' && event.side === 0);
  assert.ok(protects(use(battle, 0, 'protect')));
  use(battle, 0, 'tackle');
  assert.ok(protects(use(battle, 0, 'protect')));
});

test('Rage keeps raising Attack while its user keeps choosing Rage, and stops after another move', () => {
  const ragingAfter = (next: string, paralyzed: boolean) => {
    const battle = duel(mon('snorlax', 143, ['rage', 'tackle']), mon('rival', 143, ['tackle']));
    const snorlax = fighterOf(battle, 0);
    use(battle, 0, 'rage');
    if (paralyzed) {
      snorlax.status = { kind: 'par', turns: 0 };
      battle.random = () => 0;
    }
    use(battle, 0, next);
    battle.random = () => 0.5;
    use(battle, 1, 'tackle');
    return snorlax.boosts.atk;
  };
  assert.equal(ragingAfter('tackle', false), 0);
  assert.equal(ragingAfter('rage', true), 1);
});

test('a move that became blocked after it was chosen is stopped and named', () => {
  const battle = duel(mon('snorlax', 143, ['growl']), mon('rival', 143, ['splash']));
  fighterOf(battle, 0).volatiles.taunt = { turns: 3 };
  const events = use(battle, 0, 'growl');
  assert.ok(events.some((event) => event.type === 'cant' && event.side === 0 && event.reason === 'taunt' && event.move === fighterOf(battle, 0).moves[0].name));
  assert.equal(fighterOf(battle, 1).boosts.atk, 0);
});

test('Electrify turns the next move electric, and Ion Deluge turns only normal moves electric', () => {
  const electrified = duel(mon('charizard', 6, ['ember']), mon('snorlax', 143, ['splash']));
  fighterOf(electrified, 0).volatiles.electrify = electrified.turn;
  assert.equal(announcedType(use(electrified, 0, 'ember')), 'electric');

  const deluge = duel(mon('charizard', 6, ['ember', 'tackle']), mon('snorlax', 143, ['splash']));
  deluge.field.ionDeluge = deluge.turn;
  assert.equal(announcedType(use(deluge, 0, 'ember')), 'fire');
  assert.equal(announcedType(use(deluge, 0, 'tackle')), 'electric');
});

test('Electrify leaves Struggle without a type, so it still hits a foe that Electric moves cannot touch', () => {
  const battle = duel(mon('snorlax', 143, ['tackle']), mon('sandshrew', 27, ['splash']));
  const snorlax = fighterOf(battle, 0);
  snorlax.volatiles.electrify = battle.turn;
  useMove(battle, snorlax, { type: 'move', move: STRUGGLE_MOVE }, 0);
  assert.ok(totalDamageTo(battle.events, 1) > 0);
  assert.equal(announcedType(battle.events), null);
});

const electrified = (battle: BattleState) => {
  fighterOf(battle, 0).volatiles.electrify = battle.turn;
};
const deluged = (battle: BattleState) => {
  battle.field.ionDeluge = battle.turn;
};

test('Electrify and Ion Deluge also change the type of a move that another move calls', () => {
  const called = (key: string, charge: (battle: BattleState) => void, foe = mon('snorlax', 143, ['splash'])) => {
    const battle = duel(mon('snorlax', 143, ['sleep-talk', key]), foe);
    putToSleep(battle);
    charge(battle);
    const events = use(battle, 0, 'sleep-talk');
    return { type: calledMove(events).moveType, damage: totalDamageTo(events, 1) };
  };
  assert.equal(called('ember', electrified).type, 'electric');
  assert.equal(called('tackle', deluged).type, 'electric');
  assert.equal(called('ember', deluged).type, 'fire');
  assert.equal(called('tackle', electrified, mon('sandshrew', 27, ['splash'])).damage, 0);
});

test('Electrify and Ion Deluge change the type of a move after its user\'s ability has', () => {
  const used = (ability: string | null, key: string, charge: (battle: BattleState) => void) => {
    const battle = duel(mon('delcatty', 301, [key]), mon('snorlax', 143, ['splash']));
    fighterOf(battle, 0).ability = ability;
    charge(battle);
    const events = use(battle, 0, key);
    return { type: announcedType(events), damage: totalDamageTo(events, 1) };
  };
  assert.equal(used('normalize', 'ember', electrified).type, 'electric');
  assert.equal(used('normalize', 'ember', deluged).type, 'electric');
  assert.equal(used('pixilate', 'tackle', deluged).type, 'fairy');
  assert.equal(used('pixilate', 'tackle', electrified).type, 'electric');
  assert.ok(used('pixilate', 'tackle', electrified).damage > used(null, 'tackle', electrified).damage);
});

test('Protean changes its user type to the move it is about to use', () => {
  const battle = duel(mon('greninja', 658, ['ember']), mon('snorlax', 143, ['splash']));
  fighterOf(battle, 0).ability = 'protean';
  use(battle, 0, 'ember');
  assert.deepEqual(fighterOf(battle, 0).types, ['fire']);
});

test('Solar Beam and Solar Blade skip charging under the sun, Electro Shot under the rain, and other charge moves never do', () => {
  const charges = (key: string, weather: string) => {
    const battle = duel(mon('snorlax', 143, [key]), mon('rival', 143, ['splash']));
    Object.assign(battle.field, { weather, weatherTurns: 5 });
    return use(battle, 0, key).some((event) => event.type === 'charging');
  };
  assert.equal(charges('solar-beam', 'sun'), false);
  assert.equal(charges('solar-blade', 'sun'), false);
  assert.equal(charges('electro-shot', 'rain'), false);
  assert.equal(charges('solar-beam', 'rain'), true);
  assert.equal(charges('sky-attack', 'sun'), true);
});

test('Meteor Beam raises Special Attack once over its two turns, and Electro Shot raises it while firing at once in the rain', () => {
  const meteor = duel(mon('snorlax', 143, ['meteor-beam']), mon('rival', 143, ['splash']));
  use(meteor, 0, 'meteor-beam');
  const released = use(meteor, 0, 'meteor-beam');
  assert.ok(totalDamageTo(released, 1) > 0);
  assert.equal(fighterOf(meteor, 0).boosts.satk, 1);

  const shot = duel(mon('snorlax', 143, ['electro-shot']), mon('rival', 143, ['splash']));
  Object.assign(shot.field, { weather: 'rain', weatherTurns: 5 });
  assert.ok(totalDamageTo(use(shot, 0, 'electro-shot'), 1) > 0);
  assert.equal(fighterOf(shot, 0).boosts.satk, 1);

  const rainAfterCharge = duel(mon('snorlax', 143, ['electro-shot']), mon('rival', 143, ['splash']));
  use(rainAfterCharge, 0, 'electro-shot');
  Object.assign(rainAfterCharge.field, { weather: 'rain', weatherTurns: 5 });
  assert.ok(totalDamageTo(use(rainAfterCharge, 0, 'electro-shot'), 1) > 0);
  assert.equal(fighterOf(rainAfterCharge, 0).boosts.satk, 1);
});

test('Me First against a foe about to Struggle says it failed and leaves the foe untouched', () => {
  const battle = duel(mon('snorlax', 143, ['me-first']), mon('rival', 143, ['splash']));
  const rival = fighterOf(battle, 1);
  battle.chosen.set(rival, STRUGGLE);
  const events = use(battle, 0, 'me-first');
  assert.equal(events.filter((event) => event.type === 'nothing' && event.side === 0).length, 1);
  assert.equal(totalDamageTo(events, 1), 0);
  assert.equal(rival.hp, rival.stats.hp);
});

test('Me First fails against a foe about to use a status move', () => {
  const battle = duel(mon('snorlax', 143, ['me-first']), mon('rival', 143, ['growl']));
  const rival = fighterOf(battle, 1);
  battle.chosen.set(rival, rival.moves[0]);
  const events = use(battle, 0, 'me-first');
  assert.equal(events.filter((event) => event.type === 'nothing' && event.side === 0).length, 1);
  assert.equal(rival.boosts.atk, 0);
});

test('Damp stops Explosion but not Memento, an ordinary attack or the Explosion of a Mold Breaker user', () => {
  const underDamp = (key: string, userAbility = 'inner-focus') => {
    const battle = duel(mon('snorlax', 143, [key]), mon('psyduck', 54, ['splash']));
    fighterOf(battle, 0).ability = userAbility;
    fighterOf(battle, 1).ability = 'damp';
    return { battle, events: use(battle, 0, key) };
  };
  const explosion = underDamp('explosion');
  assert.ok(explosion.events.some((event) => event.type === 'nothing' && event.side === 0));
  assert.equal(fighterOf(explosion.battle, 0).hp, fighterOf(explosion.battle, 0).stats.hp);
  const memento = underDamp('memento');
  assert.equal(fighterOf(memento.battle, 0).hp, 0);
  assert.equal(fighterOf(memento.battle, 1).boosts.atk, -2);
  assert.ok(totalDamageTo(underDamp('tackle').events, 1) > 0);
  const moldBreaker = underDamp('explosion', 'mold-breaker');
  assert.ok(totalDamageTo(moldBreaker.events, 1) > 0);
  assert.equal(fighterOf(moldBreaker.battle, 0).hp, 0);
});

test('Dancers copy a dance fastest first, and a dancer never copies its own dance', () => {
  const battle = createBattle({
    id: 'dancers',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'A', entries: [mon('user', 741, ['swords-dance']), mon('slow', 741, ['splash'])] },
      { trainerId: 'b', name: 'B', entries: [mon('fast', 741, ['splash']), mon('plain', 143, ['splash'])] },
    ],
  });
  const [user, slow] = battle.sides[0].team;
  const fast = battle.sides[1].team[0];
  for (const fighter of [user, slow, fast]) fighter.ability = 'dancer';
  slow.stats.spd = 10;
  fast.stats.spd = 300;
  const events = use(battle, 0, 'swords-dance', {}, user);
  const dancing = events.flatMap((event) => (event.type === 'ability' ? [`${event.side}:${event.slot}`] : []));
  assert.deepEqual(dancing, ['1:0', '0:1']);
  assert.equal(user.boosts.atk, 2);
});
