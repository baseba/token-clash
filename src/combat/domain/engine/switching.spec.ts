import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleFighter, BattleState } from '../battle-types.js';
import { type Action, createBattle, submit } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';
import { fighterAt } from './state.js';
import { doSwitch, dragOut } from './switching.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const entry = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });

test('a fighter that leaves the field forgets the move it chose this turn', () => {
  const battle = createBattle({
    id: 'switching',
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'A', entries: [entry('lead', 25, ['tackle']), entry('bench', 4, ['tackle'])] },
      { trainerId: 'b', name: 'B', entries: [entry('rival', 143, ['tackle'])] },
    ],
  });
  const at = { side: 0, slot: 0 };
  const lead = fighterAt(battle, at);
  battle.chosen.set(lead, lead.moves[0]);
  doSwitch(battle, at, 1);
  assert.ok(!battle.chosen.has(lead));
});

const duel = (mine: any[], theirs: any[], random: () => number = rng(1)) => createBattle({ id: 'switching', random, sides: [{ trainerId: 'a', name: 'A', entries: mine }, { trainerId: 'b', name: 'B', entries: theirs }] });
const moveIndex = (battle: BattleState, sideIndex: number, key: string) => {
  const index = fighterAt(battle, { side: sideIndex, slot: 0 }).moves.findIndex((move) => move.key === key);
  assert.notEqual(index, -1, key);
  return index;
};
const action = (battle: BattleState, sideIndex: number, choice: string | number): Action => (typeof choice === 'number' ? { type: 'switch', to: choice } : { type: 'move', move: moveIndex(battle, sideIndex, choice) });
const playTurn = (battle: BattleState, mine: string | number, theirs: string | number): BattleEvent[] => {
  const first = action(battle, 0, mine);
  const second = action(battle, 1, theirs);
  submit(battle, 0, first);
  return submit(battle, 1, second) ?? [];
};
const hurtBy = (events: BattleEvent[], cause: string) => events.flatMap((event) => (event.type === 'hurt' && event.cause === cause ? [event.amount] : []));
const rainStarted = (events: BattleEvent[]) => events.some((event) => event.type === 'weather' && event.weather === 'rain');

test('Spikes hurt a grounded fighter coming in by an eighth, a sixth or a quarter of its HP, by layers', () => {
  for (const [layers, share] of [[1, 8], [2, 6], [3, 4]]) {
    const battle = duel([entry('lead', 143, ['splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
    battle.sides[0].hazards.spikes = layers;
    const bench = battle.sides[0].team[1];
    assert.deepEqual(hurtBy(playTurn(battle, 1, 'splash'), 'spikes'), [Math.floor(bench.stats.hp / share)], `${layers} layers`);
  }
});

test('a grounded Poison type coming in absorbs the Toxic Spikes on its side', () => {
  const battle = duel([entry('lead', 143, ['splash']), entry('muk', 89, ['splash'])], [entry('rival', 143, ['splash'])]);
  battle.sides[0].toxicSpikes = 2;
  const events = playTurn(battle, 1, 'splash');
  assert.equal(battle.sides[0].toxicSpikes, 0);
  assert.ok(events.some((event) => event.type === 'hazardEnd' && event.side === 0));
});

const sacrificeFor = (move: string, wounds: { hp?: number; status?: boolean }) => {
  const battle = duel([entry('wisher', 143, [move]), entry('bench', 143, ['tackle', 'splash'])], [entry('rival', 143, ['splash'])]);
  const bench = battle.sides[0].team[1];
  if (wounds.hp) bench.hp = wounds.hp;
  if (wounds.status) bench.status = { kind: 'psn', turns: 0 };
  bench.pp = { tackle: 1, splash: 0 };
  playTurn(battle, move, 'splash');
  submit(battle, 0, { type: 'switch', to: 1 });
  return bench;
};

test('Lunar Dance restores the HP, status and PP of the fighter that replaces its user', () => {
  const bench = sacrificeFor('lunar-dance', { hp: 10, status: true });
  assert.equal(bench.hp, bench.stats.hp);
  assert.equal(bench.status, null);
  assert.deepEqual(bench.pp, Object.fromEntries(bench.moves.map((move) => [move.key, move.pp])));
});

test('Healing Wish heals the fighter that replaces its user but leaves its PP alone', () => {
  const bench = sacrificeFor('healing-wish', { hp: 10 });
  assert.equal(bench.hp, bench.stats.hp);
  assert.deepEqual(bench.pp, { tackle: 1, splash: 0 });
});

test('a healing sacrifice still cures a replacement that only carries a status', () => {
  const bench = sacrificeFor('healing-wish', { status: true });
  assert.equal(bench.status, null);
});

test('a primal weather ends when the fighter that set it leaves the field or faints', () => {
  const leaving = duel([entry('setter', 143, ['splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  Object.assign(leaving.field, { weather: 'heavyrain', weatherTurns: Infinity, weatherSetter: leaving.sides[0].team[0] });
  assert.ok(playTurn(leaving, 1, 'splash').some((event) => event.type === 'weatherEnd' && event.weather === 'heavyrain'));
  assert.equal(leaving.field.weather, null);
  const fainting = duel([entry('setter', 143, ['explosion']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  Object.assign(fainting.field, { weather: 'harshsun', weatherTurns: Infinity, weatherSetter: fainting.sides[0].team[0] });
  playTurn(fainting, 'explosion', 'splash');
  assert.equal(fainting.field.weather, null);
});

test('when a Neutralizing Gas user leaves the field by any route, the abilities it held back start', () => {
  const gassed = () => {
    const battle = duel([entry('gas', 143, ['splash', 'u-turn']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash', 'roar'])]);
    battle.sides[0].team[0].ability = 'neutralizing-gas';
    battle.sides[1].team[0].ability = 'drizzle';
    return battle;
  };
  assert.ok(rainStarted(playTurn(gassed(), 1, 'splash')), 'switching out');
  assert.ok(rainStarted(playTurn(gassed(), 'u-turn', 'splash')), 'U-turn');
  assert.ok(rainStarted(playTurn(gassed(), 'splash', 'roar')), 'Roar');
});

test('a fighter that Emergency Exit was about to pull out but that fainted to the next hit is replaced, not switched out', () => {
  const steady = () => 0.5;
  const sizing = duel([entry('hitter', 143, ['double-hit'])], [entry('golisopod', 768, ['splash'])], steady);
  Object.assign(sizing.sides[1].team[0], { hp: 10_000, stats: { ...sizing.sides[1].team[0].stats, hp: 10_000 } });
  const [perHit] = playTurn(sizing, 'double-hit', 'splash').flatMap((event) => (event.type === 'damage' && event.side === 1 ? [event.amount] : []));
  const battle = duel([entry('hitter', 143, ['double-hit'])], [entry('golisopod', 768, ['splash']), entry('bench', 143, ['splash'])], steady);
  const golisopod = battle.sides[1].team[0];
  Object.assign(golisopod, { hp: perHit + 1, stats: { ...golisopod.stats, hp: perHit * 2 } });
  const events = playTurn(battle, 'double-hit', 'splash');
  assert.equal(golisopod.ability, 'emergency-exit');
  assert.ok(events.some((event) => event.type === 'ability' && event.side === 1));
  assert.equal(golisopod.hp, 0);
  assert.ok(!events.some((event) => event.type === 'switchOut'));
  assert.equal(battle.phase, 'replace');
  assert.equal(battle.sides[1].slots[0].mustSwitch, true);
});

test('only a fighter on the field can be dragged out', () => {
  const battle = duel([entry('lead', 143, ['splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  assert.equal(dragOut(battle, battle.sides[0].team[1]), false);
  assert.equal(battle.sides[0].slots[0].fighter, 0);
});

const sideActive = (battle: BattleState, sideIndex: number) => fighterAt(battle, { side: sideIndex, slot: 0 });
const eventsOf = (events: BattleEvent[], type: string, sideIndex: number) => events.filter((event) => event.type === type && 'side' in event && event.side === sideIndex);
const damageTo = (events: BattleEvent[], sideIndex: number) => events.flatMap((event) => (event.type === 'damage' && event.side === sideIndex ? [event.amount] : []));

test('Stakeout doubles the damage dealt to a fighter that came in this turn', () => {
  const battle = duel([entry('stalker', 143, ['tackle'])], [entry('lead', 143, ['splash']), entry('newcomer', 143, ['splash'])], () => 0.5);
  sideActive(battle, 0).ability = 'stakeout';
  const [onEntry] = damageTo(playTurn(battle, 'tackle', 1), 1);
  const [settled] = damageTo(playTurn(battle, 'tackle', 'splash'), 1);
  assert.ok(onEntry >= settled * 1.8, `${onEntry} against ${settled}`);
});

test('Illusion disguises its user as the last teammate still standing', () => {
  const disguisedAs = (lastFainted: boolean) => {
    const battle = duel([entry('first', 25, ['splash']), entry('zoroark', 571, ['splash']), entry('last', 4, ['splash'])], [entry('rival', 143, ['splash'])]);
    const [first, zoroark, last] = battle.sides[0].team;
    zoroark.ability = 'illusion';
    if (lastFainted) Object.assign(last, { hp: 0, fainted: true });
    playTurn(battle, 1, 'splash');
    return { shown: zoroark.seenAs?.name, first: first.name, last: last.name };
  };
  const allStanding = disguisedAs(false);
  assert.equal(allStanding.shown, allStanding.last);
  const lastFallen = disguisedAs(true);
  assert.equal(lastFallen.shown, lastFallen.first);
});

test('Healing Wish says so when it heals the replacement, and stays quiet for a healthy one', () => {
  const play = (hurt: boolean) => {
    const battle = duel([entry('wisher', 143, ['healing-wish']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
    if (hurt) battle.sides[0].team[1].hp = 10;
    playTurn(battle, 'healing-wish', 'splash');
    return submit(battle, 0, { type: 'switch', to: 1 }) ?? [];
  };
  const [healed] = eventsOf(play(true), 'healingWish', 0);
  assert.equal(healed?.type === 'healingWish' && healed.kind, 'healingwish');
  assert.deepEqual(eventsOf(play(false), 'healingWish', 0), []);
});

test('a Magic Guard fighter takes no Stealth Rock damage coming in', () => {
  const battle = duel([entry('lead', 143, ['splash']), entry('guarded', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  battle.sides[0].hazards.stealthrock = true;
  battle.sides[0].team[1].ability = 'magic-guard';
  assert.deepEqual(hurtBy(playTurn(battle, 1, 'splash'), 'stealthrock'), []);
});

test('Sticky Web lowers the Speed of a grounded fighter coming in, unless the hazards before it knocked it out', () => {
  const battle = duel([entry('lead', 143, ['splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  battle.sides[0].hazards.stickyweb = true;
  const events = playTurn(battle, 1, 'splash');
  assert.equal(eventsOf(events, 'stickyWeb', 0).length, 1);
  assert.equal(battle.sides[0].team[1].boosts.spd, -1);
  const fainting = duel([entry('lead', 143, ['splash']), entry('frail', 143, ['splash']), entry('spare', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  Object.assign(fainting.sides[0].hazards, { stealthrock: true, stickyweb: true });
  fainting.sides[0].team[1].hp = 1;
  assert.deepEqual(eventsOf(playTurn(fainting, 1, 'splash'), 'stickyWeb', 0), []);
});

test('a fighter knocked out by hazards on its way in never uses its entry ability', () => {
  const battle = duel([entry('lead', 143, ['splash']), entry('frail', 143, ['splash']), entry('spare', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  battle.sides[0].hazards.stealthrock = true;
  Object.assign(battle.sides[0].team[1], { hp: 1, ability: 'intimidate' });
  playTurn(battle, 1, 'splash');
  assert.equal(sideActive(battle, 1).boosts.atk, 0);
});

test('Toxic Spikes poison a grounded fighter coming in, badly with two layers, and stay down', () => {
  for (const [layers, kind] of [[1, 'psn'], [2, 'tox']] as const) {
    const battle = duel([entry('lead', 143, ['splash']), entry('bench', 25, ['splash'])], [entry('rival', 143, ['splash'])]);
    battle.sides[0].toxicSpikes = layers;
    playTurn(battle, 1, 'splash');
    assert.equal(battle.sides[0].team[1].status?.kind, kind, `${layers} layers`);
    assert.equal(battle.sides[0].toxicSpikes, layers);
  }
});

test('a fainted Natural Cure fighter keeps its status when it is replaced', () => {
  const battle = duel([entry('curer', 143, ['splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['tackle'])]);
  const curer = battle.sides[0].team[0];
  Object.assign(curer, { hp: 1, ability: 'natural-cure', status: { kind: 'par', turns: 0 } });
  playTurn(battle, 'splash', 'tackle');
  submit(battle, 0, { type: 'switch', to: 1 });
  assert.equal(curer.status?.kind, 'par');
});

test('a move learned with Mimic goes back to Mimic when its user leaves the field', () => {
  const battle = duel([entry('mimic', 143, ['mimic', 'splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['tackle'])]);
  const mimic = battle.sides[0].team[0];
  sideActive(battle, 1).stats.spd = 999;
  playTurn(battle, 'mimic', 'tackle');
  assert.deepEqual(mimic.moves.map((move) => move.key), ['tackle', 'splash']);
  playTurn(battle, 1, 'tackle');
  assert.deepEqual(mimic.moves.map((move) => move.key), ['mimic', 'splash']);
});

test('a fighter that leaves the field undoes Power Trick and Transform', () => {
  const trick = duel([entry('trickster', 143, ['power-trick']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  const trickster = trick.sides[0].team[0];
  const before = { ...trickster.stats };
  playTurn(trick, 'power-trick', 'splash');
  assert.deepEqual([trickster.stats.atk, trickster.stats.def], [before.def, before.atk]);
  playTurn(trick, 1, 'splash');
  assert.deepEqual(trickster.stats, before);
  const copy = duel([entry('ditto', 132, ['transform']), entry('bench', 143, ['splash'])], [entry('rival', 25, ['splash'])]);
  const ditto = copy.sides[0].team[0];
  const look = { types: [...ditto.types], sprite: ditto.sprite, moves: ditto.moves.map((move) => move.key) };
  playTurn(copy, 'transform', 'splash');
  assert.equal(ditto.sprite, sideActive(copy, 1).sprite);
  playTurn(copy, 1, 'splash');
  assert.deepEqual({ types: ditto.types, sprite: ditto.sprite, moves: ditto.moves.map((move) => move.key) }, look);
});

test('a fighter in a passing form goes back to its own form and stats when it leaves', () => {
  const battle = duel([entry('aegislash', 681, ['tackle']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  const aegislash = battle.sides[0].team[0];
  aegislash.ability = 'stance-change';
  const own = { ...aegislash.stats };
  playTurn(battle, 'tackle', 'splash');
  assert.equal(aegislash.form, 'aegislash-blade');
  assert.notDeepEqual(aegislash.stats, own);
  playTurn(battle, 1, 'splash');
  assert.deepEqual([aegislash.form, aegislash.sprite, aegislash.stats], [null, aegislash.baseSprite, own]);
});

test('the fighter Shed Tail sends in gets the substitute but no boosts', () => {
  const battle = duel([entry('tail', 143, ['shed-tail']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  battle.sides[0].team[0].boosts.atk = 2;
  playTurn(battle, 'shed-tail', 'splash');
  const bench = battle.sides[0].team[1];
  assert.equal(battle.sides[0].slots[0].fighter, 1);
  assert.ok(bench.volatiles.substitute);
  assert.equal(bench.boosts.atk, 0);
});

test('a Neutralizing Gas fighter coming in at the same time as a faster one announces itself first, on either side', () => {
  for (const gassing of [0, 1]) {
    const battle = duel([entry('lead', 143, ['splash']), entry('incoming', 143, ['splash'])], [entry('rival', 143, ['splash']), entry('incoming', 143, ['splash'])]);
    const [gas, quick] = [battle.sides[gassing].team[1], battle.sides[1 - gassing].team[1]];
    Object.assign(gas, { ability: 'neutralizing-gas' });
    gas.stats.spd = 10;
    quick.stats.spd = 999;
    battle.sides[1 - gassing].hazards.stealthrock = true;
    const events = playTurn(battle, 1, 1);
    const announced = events.findIndex((event) => event.type === 'ability' && event.side === gassing);
    const hurt = events.findIndex((event) => event.type === 'hurt' && event.side === 1 - gassing);
    assert.ok(announced !== -1 && announced < hurt, `gas on side ${gassing}`);
  }
});

test('a Neutralizing Gas user that U-turns out to an Intimidate fighter lowers the foe Attack once', () => {
  const battle = duel([entry('gas', 143, ['u-turn']), entry('intimidator', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  battle.sides[0].team[0].ability = 'neutralizing-gas';
  battle.sides[0].team[0].stats.spd = 999;
  battle.sides[0].team[1].ability = 'intimidate';
  playTurn(battle, 'u-turn', 'splash');
  assert.equal(sideActive(battle, 1).boosts.atk, -1);
});

test('abilities that Neutralizing Gas held back start the moment its user faints', () => {
  const battle = duel([entry('gas', 143, ['splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['tackle'])]);
  Object.assign(battle.sides[0].team[0], { ability: 'neutralizing-gas', hp: 1 });
  sideActive(battle, 1).ability = 'drizzle';
  assert.ok(rainStarted(playTurn(battle, 'splash', 'tackle')));
});

const knockedOut = (mine: string, theirs: string, setUp: (target: BattleFighter, attacker: BattleFighter) => void = () => {}) => {
  const battle = duel([entry('target', 143, [mine]), entry('bench', 143, ['splash'])], [entry('attacker', 143, [theirs]), entry('spare', 143, ['splash'])]);
  const [target, attacker] = [sideActive(battle, 0), sideActive(battle, 1)];
  target.hp = 1;
  target.stats.spd = 999;
  setUp(target, attacker);
  return { events: playTurn(battle, mine, theirs), target, attacker };
};

test('Destiny Bond takes down the foe that knocks its user out, before the recoil of that blow can', () => {
  const bonded = knockedOut('destiny-bond', 'tackle');
  assert.equal(bonded.attacker.hp, 0);
  assert.equal(eventsOf(bonded.events, 'destinyBond', 1).length, 1);
  const recoiled = knockedOut('destiny-bond', 'double-edge', (_target, attacker) => (attacker.hp = 1));
  assert.equal(recoiled.attacker.hp, 0);
  assert.equal(eventsOf(recoiled.events, 'destinyBond', 1).length, 1);
  assert.deepEqual(hurtBy(recoiled.events, 'recoil'), []);
});

test('Destiny Bond is announced even when the foe that knocks its user out has already fallen to Rough Skin', () => {
  const { events, attacker } = knockedOut('destiny-bond', 'tackle', (target, foe) => {
    target.ability = 'rough-skin';
    foe.hp = 1;
  });
  assert.deepEqual(hurtBy(events, 'ability'), [1]);
  assert.equal(attacker.hp, 0);
  const order = events.flatMap((event) => (event.type === 'faint' || event.type === 'destinyBond' ? [`${event.type} ${event.side}`] : []));
  assert.deepEqual(order, ['faint 0', 'destinyBond 1', 'faint 1']);
});

test('Destiny Bond takes nobody down when its user faints to poison', () => {
  const poisoned = knockedOut('destiny-bond', 'splash', (target) => (target.status = { kind: 'psn', turns: 0 }));
  assert.equal(poisoned.target.hp, 0);
  assert.equal(poisoned.attacker.hp, poisoned.attacker.stats.hp);
  assert.deepEqual(eventsOf(poisoned.events, 'destinyBond', 1), []);
});

test('Grudge empties the move that knocks its user out, and says nothing when no PP was left', () => {
  const full = knockedOut('grudge', 'tackle');
  assert.equal(full.attacker.pp.tackle, 0);
  assert.equal(eventsOf(full.events, 'grudge', 1).length, 1);
  const last = knockedOut('grudge', 'tackle', (_target, attacker) => (attacker.pp.tackle = 1));
  assert.deepEqual(eventsOf(last.events, 'grudge', 1), []);
});

test('Aftermath hurts the foe whose contact move knocks its user out', () => {
  const { events, attacker } = knockedOut('splash', 'tackle', (target) => (target.ability = 'aftermath'));
  assert.ok(attacker.hp < attacker.stats.hp);
  assert.ok(events.some((event) => event.type === 'ability' && event.side === 0));
});

test('Moxie raises the Attack of a fighter that knocks out a foe', () => {
  assert.equal(knockedOut('splash', 'tackle', (_target, attacker) => (attacker.ability = 'moxie')).attacker.boosts.atk, 1);
});

const knockoutSteps = (events: BattleEvent[]) =>
  events.flatMap((event) =>
    event.type === 'faint' || event.type === 'boost' || event.type === 'ability' ? [`${event.type} ${event.side}`] : event.type === 'hurt' ? [`${event.cause} ${event.side}`] : []);

test('the foe a recoil move knocks out faints before the recoil, so Moxie still raises the Attack of a fighter the recoil takes down', () => {
  const { events, attacker } = knockedOut('splash', 'double-edge', (_target, attacker) => Object.assign(attacker, { ability: 'moxie', hp: 1 }));
  assert.equal(attacker.hp, 0);
  assert.deepEqual(knockoutSteps(events), ['faint 0', 'ability 1', 'boost 1', 'recoil 1', 'faint 1']);
});

test('Battle Bond goes off on the knockout even when the recoil of that blow then takes its fighter down', () => {
  const { events, attacker } = knockedOut('splash', 'double-edge', (_target, attacker) => Object.assign(attacker, { ability: 'battle-bond', hp: 1 }));
  assert.equal(attacker.hp, 0);
  assert.equal(attacker.battleBondUsed, true);
  assert.deepEqual(knockoutSteps(events), ['faint 0', 'ability 1', 'boost 1', 'boost 1', 'boost 1', 'recoil 1', 'faint 1']);
});

test('Battle Bond stays unused when Aftermath knocks its fighter out before the foe it hit faints', () => {
  const { events, attacker } = knockedOut('splash', 'tackle', (target, attacker) => {
    target.ability = 'aftermath';
    Object.assign(attacker, { ability: 'battle-bond', hp: 1 });
  });
  assert.equal(attacker.hp, 0);
  assert.ok(!events.some((event) => event.type === 'ability' && event.side === 1));
});

test('a Life Orb takes its toll after the foe its holder knocked out has fainted', () => {
  const { events, attacker } = knockedOut('splash', 'tackle', (_target, attacker) => (attacker.item = 'life-orb'));
  assert.ok(attacker.hp > 0);
  assert.deepEqual(knockoutSteps(events), ['faint 0', 'item 1']);
});

test('a Grudge user that faints to poison takes no move from anyone', () => {
  const battle = duel([entry('grudger', 143, ['grudge']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  const grudger = sideActive(battle, 0);
  Object.assign(grudger, { hp: 1, status: { kind: 'psn', turns: 0 } });
  const events = playTurn(battle, 'grudge', 'splash');
  assert.equal(grudger.hp, 0);
  assert.deepEqual(eventsOf(events, 'grudge', 1), []);
});

const roared = (setUp: (battle: BattleState) => void, bench = 2) => {
  const theirs = [entry('rival', 143, ['splash']), ...Array.from({ length: bench }, (_, index) => entry(`bench-${index}`, 143, ['splash']))];
  const battle = duel([entry('roarer', 143, ['roar'])], theirs);
  setUp(battle);
  return { battle, events: playTurn(battle, 'roar', 'splash') };
};
const failed = (events: BattleEvent[]) => events.some((event) => event.type === 'nothing' && event.side === 0);

test('Roar drags in a random fighter from the bench, which takes the hazards, and does not fail', () => {
  const { battle, events } = roared((roaring) => {
    roaring.sides[1].hazards.stealthrock = true;
    roaring.random = () => 0.99;
  });
  assert.equal(battle.sides[1].slots[0].fighter, 2);
  assert.equal(hurtBy(events, 'stealthrock').length, 1);
  assert.equal(failed(events), false);
});

test('Roar fails against Suction Cups, Ingrain or an empty bench', () => {
  assert.ok(failed(roared((battle) => (sideActive(battle, 1).ability = 'suction-cups')).events), 'Suction Cups');
  assert.ok(failed(roared((battle) => (sideActive(battle, 1).volatiles.ingrain = true)).events), 'Ingrain');
  assert.ok(failed(roared(() => {}, 0).events), 'empty bench');
});

test('Guard Dog keeps its holder on the field against Roar, Whirlwind, Dragon Tail and Circle Throw', () => {
  const draggedBy = (move: string, ability: string | null) => {
    const battle = duel([entry('phazer', 143, [move])], [entry('dog', 143, ['splash']), entry('bench', 143, ['splash'])], () => 0.5);
    sideActive(battle, 1).ability = ability;
    return eventsOf(playTurn(battle, move, 'splash'), 'dragged', 1).length;
  };
  for (const move of ['roar', 'whirlwind', 'dragon-tail', 'circle-throw']) assert.deepEqual([draggedBy(move, null), draggedBy(move, 'guard-dog')], [1, 0], move);
});

test('stats shared by Power Split or Guard Split or swapped by Speed Swap wear off when the fighter leaves the field', () => {
  for (const move of ['power-split', 'guard-split', 'speed-swap']) {
    const battle = duel([entry('splitter', 143, [move]), entry('bench', 143, ['splash'])], [entry('rival', 25, ['splash'])]);
    const splitter = battle.sides[0].team[0];
    const own = { ...splitter.stats };
    playTurn(battle, move, 'splash');
    assert.notDeepEqual(splitter.stats, own, move);
    playTurn(battle, 1, 'splash');
    assert.deepEqual(splitter.stats, own, move);
  }
});

test('Palafin keeps its Hero Form when it leaves the field again', () => {
  const battle = duel([entry('palafin', 964, ['splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  const palafin = battle.sides[0].team[0];
  palafin.ability = 'zero-to-hero';
  playTurn(battle, 1, 'splash');
  playTurn(battle, 0, 'splash');
  assert.equal(palafin.form, 'palafin-hero');
  playTurn(battle, 1, 'splash');
  assert.equal(palafin.form, 'palafin-hero');
});

test('the attacker Destiny Bond takes down faints right after the bond, before the other fighters its spread move knocked out', () => {
  const battle = createBattle({
    id: 'switching-doubles',
    slots: 2,
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'A', entries: [entry('bonded', 143, ['destiny-bond']), entry('partner', 143, ['splash']), entry('bench-a', 143, ['splash']), entry('bench-b', 143, ['splash'])] },
      { trainerId: 'b', name: 'B', entries: [entry('slider', 143, ['rock-slide']), entry('idle', 143, ['splash']), entry('bench-c', 143, ['splash']), entry('bench-d', 143, ['splash'])] },
    ],
  });
  const [bonded, partner] = [fighterAt(battle, { side: 0, slot: 0 }), fighterAt(battle, { side: 0, slot: 1 })];
  Object.assign(bonded, { hp: 1, stats: { ...bonded.stats, spd: 999 } });
  partner.hp = 1;
  battle.random = () => 0.5;
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  const order = events.flatMap((event) => (event.type === 'faint' || event.type === 'destinyBond' ? [`${event.type} ${event.side}:${'slot' in event ? event.slot : ''}`] : []));
  assert.deepEqual(order, ['faint 0:0', 'destinyBond 1:0', 'faint 1:0', 'faint 0:1']);
});

test('Destiny Bond does not take down the ally whose Earthquake knocks its user out', () => {
  const battle = createBattle({
    id: 'switching-doubles',
    slots: 2,
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'A', entries: [entry('bonded', 143, ['destiny-bond']), entry('shaker', 143, ['earthquake']), entry('bench-a', 143, ['splash']), entry('bench-b', 143, ['splash'])] },
      { trainerId: 'b', name: 'B', entries: [entry('idle', 143, ['splash']), entry('other', 143, ['splash']), entry('bench-c', 143, ['splash']), entry('bench-d', 143, ['splash'])] },
    ],
  });
  const [bonded, shaker] = [fighterAt(battle, { side: 0, slot: 0 }), fighterAt(battle, { side: 0, slot: 1 })];
  Object.assign(bonded, { hp: 1, stats: { ...bonded.stats, spd: 999 } });
  battle.random = () => 0.5;
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  assert.equal(bonded.hp, 0);
  assert.equal(shaker.hp, shaker.stats.hp);
  assert.deepEqual(events.filter((event) => event.type === 'destinyBond'), []);
});
