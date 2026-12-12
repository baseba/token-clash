import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Action, type BattleEvent, type BattleSideInput, type BattleState, choices, createBattle, submit } from './battle.js';
import { fighterAt } from './engine/state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[] = ['splash']): any => ({ id: `dm${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });

const USER = { side: 0, slot: 0 };
const ALLY = { side: 0, slot: 1 };
const LEFT = { side: 1, slot: 0 };
const RIGHT = { side: 1, slot: 1 };
const FIRST: Action = { type: 'move', move: 0 };
const BENCHED = () => [mon(143), mon(143), mon(143), mon(143)];

function duel(ours: BattleSideInput['entries'], theirs: BattleSideInput['entries'] = BENCHED(), random: () => number = () => 0.5): BattleState {
  return createBattle({ id: 'moves', slots: 2, random, sides: [{ trainerId: 'a', name: 'Ana', entries: ours }, { trainerId: 'b', name: 'Beto', entries: theirs }] });
}

function play(battle: BattleState, ours: Action[], theirs: Action[] = [FIRST, FIRST]): BattleEvent[] {
  submit(battle, 0, ...ours);
  return submit(battle, 1, ...theirs) ?? [];
}

const noBench = (events: BattleEvent[]) => events.some((event) => event.type === 'nothing' && event.reason === 'noBench' && event.side === 0 && event.slot === 0);

test('Shed Tail with no fighter of its own on the bench fails at no cost, even beside a living ally', () => {
  const battle = duel([mon(143, ['shed-tail']), mon(143)]);
  const user = fighterAt(battle, USER);
  const events = play(battle, [FIRST, FIRST]);
  assert.equal(user.hp, user.stats.hp);
  assert.ok(noBench(events), JSON.stringify(events));
});

test('in duo the partner bench is not the bench of the Shed Tail user', () => {
  const battle = createBattle({
    id: 'duo',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(143, ['shed-tail'])], partner: { trainerId: 'c', name: 'Carla', entries: [mon(143), mon(143)] } },
      { trainerId: 'b', name: 'Beto', entries: [mon(143)], partner: { trainerId: 'd', name: 'Dani', entries: [mon(143)] } },
    ],
  });
  const user = fighterAt(battle, USER);
  submit(battle, 0, FIRST);
  submit(battle, 1, FIRST);
  const events = [submit(battle, 2, FIRST), submit(battle, 3, FIRST)].flatMap((step) => step ?? []);
  assert.equal(user.hp, user.stats.hp);
  assert.ok(noBench(events), JSON.stringify(events));
});

test('Teleport and Baton Pass with no fighter of their own on the bench say so', () => {
  for (const move of ['teleport', 'baton-pass']) {
    const battle = duel([mon(143, [move]), mon(143)]);
    assert.ok(noBench(play(battle, [FIRST, FIRST])), move);
  }
});

test('Parting Shot with no fighter of its own on the bench lowers the stats and leaves no switch pending', () => {
  const battle = duel([mon(143, ['parting-shot']), mon(143)]);
  play(battle, [{ type: 'move', move: 0, aim: LEFT }, FIRST]);
  assert.equal(fighterAt(battle, LEFT).boosts.atk, -1);
  assert.equal(fighterAt(battle, USER).volatiles.switchNow, undefined);
  assert.equal(battle.phase, 'choose');
});

const hurtAt = (battle: BattleState, at: { side: number; slot: number }) => fighterAt(battle, at).hp < fighterAt(battle, at).stats.hp;
const immuneAt = (events: BattleEvent[], at: { side: number; slot: number }) => events.some((event) => event.type === 'immune' && event.side === at.side && event.slot === at.slot);

test('Synchronoise skips a target that shares no type with the user and hits the others', () => {
  const battle = duel([mon(143, ['synchronoise']), mon(143)], [mon(1), mon(143), mon(143), mon(143)]);
  const events = play(battle, [FIRST, FIRST]);
  assert.ok(immuneAt(events, LEFT), JSON.stringify(events));
  assert.deepEqual([hurtAt(battle, LEFT), hurtAt(battle, RIGHT), hurtAt(battle, ALLY)], [false, true, true]);
});

test('Captivate skips a foe of the same gender and charms the other', () => {
  const battle = duel([mon(143, ['captivate']), mon(143)]);
  fighterAt(battle, USER).gender = 'male';
  fighterAt(battle, LEFT).gender = 'male';
  fighterAt(battle, RIGHT).gender = 'female';
  const events = play(battle, [FIRST, FIRST]);
  assert.ok(immuneAt(events, LEFT), JSON.stringify(events));
  assert.deepEqual([fighterAt(battle, LEFT).boosts.satk, fighterAt(battle, RIGHT).boosts.satk], [0, -2]);
});

test('Nature Power sends the move it calls at the foe it was aimed at', () => {
  const battle = duel([mon(143, ['nature-power']), mon(143)]);
  play(battle, [{ type: 'move', move: 0, aim: LEFT }, FIRST]);
  assert.deepEqual([hurtAt(battle, LEFT), hurtAt(battle, RIGHT)], [true, false]);
});

test('Howl raises the Attack of the user and its ally', () => {
  const battle = duel([mon(143, ['howl']), mon(143)]);
  play(battle, [FIRST, FIRST]);
  assert.deepEqual([fighterAt(battle, USER).boosts.atk, fighterAt(battle, ALLY).boosts.atk], [1, 1]);
});

test('an ally with Soundproof or Good as Gold is immune to Howl unless the user has Mold Breaker, and a Soundproof user still boosts both', () => {
  const rows = [
    { user: 'thick-fat', ally: 'soundproof', allyBoost: 0 },
    { user: 'mold-breaker', ally: 'soundproof', allyBoost: 1 },
    { user: 'thick-fat', ally: 'good-as-gold', allyBoost: 0 },
    { user: 'mold-breaker', ally: 'good-as-gold', allyBoost: 1 },
    { user: 'soundproof', ally: 'thick-fat', allyBoost: 1 },
  ];
  for (const { user, ally, allyBoost } of rows) {
    const battle = duel([mon(143, ['howl']), mon(143)]);
    fighterAt(battle, USER).ability = user;
    fighterAt(battle, ALLY).ability = ally;
    const events = play(battle, [FIRST, FIRST]);
    const label = `${user} user, ${ally} ally`;
    assert.deepEqual([fighterAt(battle, USER).boosts.atk, fighterAt(battle, ALLY).boosts.atk], [1, allyBoost], label);
    assert.equal(immuneAt(events, ALLY), allyBoost === 0, label);
  }
});

test('Armor Tail, Dazzling and Queenly Majesty let an ally’s Prankster moves through but refuse a foe’s Quick Attack', () => {
  for (const guard of ['armor-tail', 'dazzling', 'queenly-majesty']) {
    const battle = duel([mon(143, ['heal-pulse', 'howl', 'splash']), mon(143)], [mon(143, ['splash', 'quick-attack']), mon(143), mon(143), mon(143)]);
    fighterAt(battle, USER).ability = 'prankster';
    fighterAt(battle, ALLY).ability = guard;
    fighterAt(battle, ALLY).hp = 100;
    const healed = play(battle, [{ type: 'move', move: 0, aim: ALLY }, FIRST]);
    const howled = play(battle, [{ type: 'move', move: 1 }, FIRST]);
    assert.ok(fighterAt(battle, ALLY).hp > 100, guard);
    assert.equal(fighterAt(battle, ALLY).boosts.atk, 1, guard);
    assert.equal(immuneAt([...healed, ...howled], ALLY), false, guard);
    const hpBefore = fighterAt(battle, ALLY).hp;
    const attacked = play(battle, [{ type: 'move', move: 2 }, FIRST], [{ type: 'move', move: 1, aim: ALLY }, FIRST]);
    assert.equal(fighterAt(battle, ALLY).hp, hpBefore, guard);
    assert.ok(immuneAt(attacked, ALLY), guard);
  }
});

test('Life Dew heals the user and its ally, and Jungle Healing also cures them', () => {
  for (const move of ['life-dew', 'jungle-healing']) {
    const battle = duel([mon(143, [move]), mon(7)]);
    for (const at of [USER, ALLY]) fighterAt(battle, at).hp = 100;
    fighterAt(battle, ALLY).status = { kind: 'psn', turns: 0 };
    play(battle, [FIRST, FIRST]);
    assert.ok(fighterAt(battle, USER).hp > 100, move);
    assert.ok(fighterAt(battle, ALLY).hp > 100, move);
    assert.equal(fighterAt(battle, ALLY).status?.kind ?? null, move === 'jungle-healing' ? null : 'psn', move);
  }
});

function screenedShare(slots: 1 | 2, screen: string, move: string): number {
  const dealt = (screened: boolean) => {
    const party = slots === 2 ? BENCHED() : [mon(143), mon(143)];
    const battle = createBattle({
      id: 'screen',
      slots,
      random: () => 0.5,
      sides: [{ trainerId: 'a', name: 'Ana', entries: [mon(143, [move]), ...party.slice(1)] }, { trainerId: 'b', name: 'Beto', entries: party }],
    });
    if (screened) battle.sides[1].screens[screen] = 5;
    const aimed: Action = choices(battle, 0)[0].aims.length ? { type: 'move', move: 0, aim: LEFT } : FIRST;
    submit(battle, 0, ...(slots === 2 ? [aimed, FIRST] : [FIRST]));
    const events = submit(battle, 1, ...(slots === 2 ? [FIRST, FIRST] : [FIRST])) ?? [];
    return events.flatMap((event) => (event.type === 'damage' && event.side === 1 ? [event.amount] : []))[0];
  };
  return dealt(true) / dealt(false);
}

test('in two slots Reflect, Light Screen and Aurora Veil cut damage to about two thirds, and singles keeps a half', () => {
  for (const [screen, move] of [['reflect', 'body-slam'], ['lightscreen', 'hyper-voice'], ['auroraveil', 'body-slam']]) {
    const doubles = screenedShare(2, screen, move);
    assert.ok(doubles > 0.64 && doubles < 0.69, `${screen} ${doubles}`);
    const singles = screenedShare(1, screen, move);
    assert.ok(singles > 0.47 && singles < 0.53, `${screen} ${singles}`);
  }
});

test('a two-turn move lands on the slot it was aimed at when it charged, with no new aim to choose', () => {
  const battle = duel([mon(143, ['solar-beam']), mon(143)]);
  play(battle, [{ type: 'move', move: 0, aim: RIGHT }, FIRST]);
  assert.deepEqual(choices(battle, 0)[0].aims, []);
  submit(battle, 0, { type: 'move', move: 0, aim: LEFT }, FIRST);
  assert.deepEqual(battle.sides[0].slots[0].action, { type: 'move', move: 0 });
  submit(battle, 1, FIRST, FIRST);
  assert.deepEqual([hurtAt(battle, LEFT), hurtAt(battle, RIGHT)], [false, true]);
});

test('a two-turn move whose locked foe fainted turns to the foe still standing', () => {
  const battle = duel([mon(143, ['solar-beam']), mon(143)], [mon(143), mon(143)]);
  play(battle, [{ type: 'move', move: 0, aim: RIGHT }, FIRST]);
  fighterAt(battle, RIGHT).hp = 0;
  play(battle, [FIRST, FIRST], [FIRST]);
  assert.ok(hurtAt(battle, LEFT));
});

test('under Trick Room the slowest fighter with Lightning Rod draws the move', () => {
  const drawn = (trickRoom: boolean) => {
    const battle = duel([mon(143, ['thunderbolt']), mon(143)], [mon(143), mon(135), mon(143), mon(143)]);
    fighterAt(battle, ALLY).ability = 'lightning-rod';
    fighterAt(battle, RIGHT).ability = 'lightning-rod';
    if (trickRoom) battle.field.rooms.trickroom = 5;
    play(battle, [{ type: 'move', move: 0, aim: LEFT }, FIRST]);
    return [fighterAt(battle, ALLY).boosts.satk, fighterAt(battle, RIGHT).boosts.satk];
  };
  assert.deepEqual(drawn(false), [0, 1]);
  assert.deepEqual(drawn(true), [1, 0]);
});

test('a Ground-type Lightning Rod holder that draws Thunder Wave absorbs it instead of being immune', () => {
  const battle = duel([mon(143, ['thunder-wave']), mon(143)], [mon(143), mon(111), mon(143), mon(143)]);
  fighterAt(battle, RIGHT).ability = 'lightning-rod';
  const events = play(battle, [{ type: 'move', move: 0, aim: LEFT }, FIRST]);
  assert.equal(fighterAt(battle, RIGHT).boosts.satk, 1);
  assert.equal(fighterAt(battle, LEFT).status, null);
  assert.ok(!immuneAt(events, RIGHT), JSON.stringify(events));
});

const on = (events: BattleEvent[], type: BattleEvent['type'], at: { side: number; slot: number }) =>
  events.filter((event) => event.type === type && 'slot' in event && event.side === at.side && event.slot === at.slot).length;

test('a move that hits both foes costs its Life Orb holder once and heals its Shell Bell holder once, for all its damage', () => {
  const slide = (item: string) => {
    const battle = duel([mon(143, ['rock-slide']), mon(143)]);
    fighterAt(battle, USER).item = item;
    fighterAt(battle, USER).hp = 100;
    const events = play(battle, [FIRST, FIRST]);
    const dealt = events.reduce((sum, event) => sum + (event.type === 'damage' && event.side === LEFT.side ? event.amount : 0), 0);
    return { battle, events, dealt };
  };
  const orb = slide('life-orb');
  assert.equal(on(orb.events, 'hurt', USER), 1);
  assert.equal(fighterAt(orb.battle, USER).hp, 100 - Math.floor(fighterAt(orb.battle, USER).stats.hp / 10));

  const bell = slide('shell-bell');
  assert.equal(on(bell.events, 'heal', USER), 1);
  assert.equal(fighterAt(bell.battle, USER).hp, 100 + Math.floor(bell.dealt / 8));
});

test('Wide Guard blocks a spread move on both slots and lets a single-target move through', () => {
  const battle = duel([mon(143, ['wide-guard']), mon(143)], [mon(143, ['rock-slide']), mon(143, ['tackle']), mon(143), mon(143)]);
  const events = play(battle, [FIRST, FIRST], [FIRST, { type: 'move', move: 0, aim: ALLY }]);
  assert.deepEqual([on(events, 'protected', USER), on(events, 'protected', ALLY)], [1, 1]);
  assert.deepEqual([on(events, 'damage', USER), on(events, 'damage', ALLY)], [0, 1]);
});

test('Quick Guard blocks foe priority moves on both slots', () => {
  const battle = duel([mon(143, ['quick-guard']), mon(143)], [mon(143, ['quick-attack']), mon(143, ['quick-attack']), mon(143), mon(143)]);
  const events = play(battle, [FIRST, FIRST], [{ type: 'move', move: 0, aim: USER }, { type: 'move', move: 0, aim: ALLY }]);
  assert.deepEqual([on(events, 'protected', USER), on(events, 'protected', ALLY)], [1, 1]);
  assert.deepEqual([on(events, 'damage', USER), on(events, 'damage', ALLY)], [0, 0]);
});

test('Protect against a spread move shields only its own slot, and the other still takes three quarters', () => {
  const slide = (allyMove: string, single: boolean) => {
    const battle = duel([mon(143), mon(143, [allyMove])], [mon(143, ['rock-slide']), mon(143), mon(143), mon(143)]);
    if (single) fighterAt(battle, ALLY).hp = 0;
    const events = play(battle, single ? [FIRST] : [FIRST, FIRST]);
    return { events, dealt: events.flatMap((event) => (event.type === 'damage' && event.side === 0 && event.slot === 0 ? [event.amount] : []))[0] };
  };
  const shielded = slide('protect', false);
  assert.equal(on(shielded.events, 'protected', ALLY), 1);
  assert.equal(on(shielded.events, 'damage', ALLY), 0);
  assert.equal(shielded.dealt, slide('splash', false).dealt);
  assert.ok(shielded.dealt < slide('splash', true).dealt);
});

test('Explosion hits both foes and the ally, and the user faints', () => {
  const battle = duel([mon(143, ['explosion']), mon(143)]);
  const events = play(battle, [FIRST, FIRST]);
  assert.deepEqual([on(events, 'damage', LEFT), on(events, 'damage', RIGHT), on(events, 'damage', ALLY)], [1, 1, 1]);
  assert.equal(fighterAt(battle, USER).hp, 0);
});

test('an Explosion that knocks out every fighter left on both sides loses the battle for its user', () => {
  const battle = duel([mon(143, ['explosion']), mon(143)], [mon(143), mon(143)]);
  for (const at of [USER, ALLY, LEFT, RIGHT]) fighterAt(battle, at).hp = 1;
  play(battle, [FIRST, FIRST]);
  assert.deepEqual([battle.status, battle.winner], ['finished', 1]);
});

test('U-turn pauses the turn for the switch, and the turn resumes with the others moving', () => {
  const battle = duel([mon(135, ['u-turn']), mon(143), mon(7), mon(1)]);
  const first = play(battle, [{ type: 'move', move: 0, aim: LEFT }, FIRST]);
  assert.equal(battle.phase, 'switchout');
  assert.ok(on(first, 'damage', LEFT) === 1);
  assert.equal(on(first, 'move', ALLY), 0);
  const rest = submit(battle, 0, { type: 'switch', to: 2 }) ?? [];
  assert.equal(fighterAt(battle, USER).speciesId, 7);
  assert.deepEqual([on(rest, 'move', ALLY), on(rest, 'move', LEFT), on(rest, 'move', RIGHT)], [1, 1, 1]);
  assert.equal(battle.phase, 'choose');
});

test('a spread draining move drains each foe as it hits it, and a user that falls to one Liquid Ooze leaves the next one quiet', () => {
  const drainBoth = (userHp: number, foeAbility: string | null) => {
    const battle = duel([mon(143, ['matcha-gotcha']), mon(143), mon(143)], [mon(73), mon(73), mon(143)]);
    fighterAt(battle, USER).hp = userHp;
    for (const at of [LEFT, RIGHT]) fighterAt(battle, at).ability = foeAbility;
    const step = (event: BattleEvent): string | null => {
      if (event.type === 'damage' || event.type === 'ability') return `${event.type} ${event.side}:${event.slot}`;
      if (event.type === 'heal') return 'heal';
      return event.type === 'hurt' ? String(event.cause) : null;
    };
    return play(battle, [FIRST, FIRST]).flatMap((event) => step(event) ?? []);
  };
  assert.deepEqual(drainBoth(1, null), ['damage 1:0', 'heal', 'damage 1:1', 'heal']);
  assert.deepEqual(drainBoth(200, 'liquid-ooze'), ['damage 1:0', 'ability 1:0', 'ooze', 'damage 1:1', 'ability 1:1', 'ooze']);
  assert.deepEqual(drainBoth(1, 'liquid-ooze'), ['damage 1:0', 'ability 1:0', 'ooze', 'damage 1:1']);
});

test('Encore on the move its target already chose for this turn leaves the aim of that move alone', () => {
  const battle = duel([mon(6, ['encore', 'splash']), mon(143)], [mon(143, ['tackle']), mon(143)]);
  const encorer = { side: 0, slot: 0 };
  const aimedAtTheEncorer: Action = { type: 'move', move: 0, aim: encorer };
  play(battle, [{ type: 'move', move: 1 }, FIRST], [aimedAtTheEncorer, FIRST]);
  const events = play(battle, [{ type: 'move', move: 0, aim: LEFT }, FIRST], [aimedAtTheEncorer, FIRST]);
  assert.equal(fighterAt(battle, LEFT).volatiles.encore?.key, 'tackle');
  assert.deepEqual(events.flatMap((event) => (event.type === 'damage' ? [[event.side, event.slot]] : [])), [[encorer.side, encorer.slot]]);
});

test('a move that Encore swaps in does not keep the aim of the move it replaces', () => {
  const battle = duel([mon(6, ['encore', 'splash']), mon(143)], [mon(143, ['tackle', 'pound']), mon(143)]);
  play(battle, [{ type: 'move', move: 1 }, FIRST], [{ type: 'move', move: 1, aim: ALLY }, FIRST]);
  const events = play(battle, [{ type: 'move', move: 0, aim: LEFT }, FIRST], [{ type: 'move', move: 0, aim: RIGHT }, FIRST]);
  assert.deepEqual(events.flatMap((event) => (event.type === 'move' && event.side === LEFT.side && event.slot === LEFT.slot ? [event.key] : [])), ['pound']);
  assert.deepEqual(events.flatMap((event) => (event.type === 'damage' ? [event.side] : [])), [ALLY.side]);
});
