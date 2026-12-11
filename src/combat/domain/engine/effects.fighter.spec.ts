import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../battle.js';
import { moveData } from '../moves.js';
import { rng } from '../../../shared/domain/random.js';
import { speedOf } from './ability-engine.js';
import { doSwitch } from './switching.js';
import { publicMoves } from './fighter-view.js';
import { breakIllusion, changeForm, heal, setTypes, transform, typeEffectiveness } from './effects.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, finalID: number, moves = ['splash']): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });
const duel = (mine = 143, theirs = 143, theirMoves?: string[]) => {
  const battle = createBattle({ id: 'effects-fighter', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon('mine', mine)] }, { trainerId: 'b', name: 'B', entries: [mon('theirs', theirs, theirMoves)] }] });
  battle.events = [];
  return { battle, user: battle.sides[0].team[0], rival: battle.sides[1].team[0] };
};
const withBench = (mine: number, theirs: number, theirMoves?: string[]) => {
  const battle = createBattle({
    id: 'effects-fighter',
    random: rng(1),
    sides: [{ trainerId: 'a', name: 'A', entries: [mon('mine', mine), mon('bench', 143)] }, { trainerId: 'b', name: 'B', entries: [mon('theirs', theirs, theirMoves)] }],
  });
  battle.events = [];
  return { battle, user: battle.sides[0].team[0], rival: battle.sides[1].team[0] };
};
const inUse = (id: string): any => ({ ...moveData(id), slot: 0 });

test('a fainted fighter cannot be healed', () => {
  const { battle, rival } = duel();
  rival.hp = 0;
  assert.equal(heal(battle, rival, 50), 0);
  assert.equal(rival.hp, 0);
  assert.deepEqual(battle.events, []);
});

test('a silent heal is marked quiet for the battle log', () => {
  const { battle, rival } = duel();
  rival.hp = 10;
  assert.equal(heal(battle, rival, 20, { silent: true }), 20);
  assert.deepEqual(battle.events, [{ type: 'heal', side: 1, amount: 20, hp: 30, max: rival.stats.hp, quiet: true }]);
});

test('a type change is announced with the new types', () => {
  const { battle, rival } = duel();
  setTypes(battle, rival, ['fire', 'water']);
  assert.deepEqual(rival.types, ['fire', 'water']);
  assert.deepEqual(battle.events, [{ type: 'types', side: 1, types: ['fire', 'water'] }]);
});

test('Transform copies the target, and switching out restores what it replaced', () => {
  const { battle, user, rival } = withBench(132, 6, ['flamethrower', 'wing-attack']);
  const original = { types: user.types, stats: user.stats, moves: user.moves, sprite: user.sprite, floats: user.floats, pp: user.pp };
  rival.boosts.atk = 2;
  transform(battle, user, rival);
  assert.deepEqual(user.pp, { flamethrower: 5, 'wing-attack': 5 });
  assert.deepEqual(user.moves.map((move) => move.flags), rival.moves.map((move) => move.flags));
  assert.deepEqual(battle.events, [
    {
      type: 'transform',
      side: 0,
      into: rival.name,
      sprite: rival.sprite,
      floats: rival.floats,
      types: ['fire', 'flying'],
      stats: { ...rival.stats, hp: original.stats.hp },
      moves: publicMoves(user),
      boosts: { ...rival.boosts },
    },
  ]);
  doSwitch(battle, { side: 0, slot: 0 }, 1);
  assert.deepEqual({ types: user.types, stats: user.stats, moves: user.moves, sprite: user.sprite, floats: user.floats, pp: user.pp }, original);
});

test('an unknown form leaves the fighter as it was', () => {
  const { battle, rival } = duel();
  const before = { stats: rival.stats, types: rival.types, sprite: rival.sprite, form: rival.form };
  changeForm(battle, rival, 'no-such-form');
  assert.deepEqual({ stats: rival.stats, types: rival.types, sprite: rival.sprite, form: rival.form }, before);
  assert.deepEqual(battle.events, []);
});

test('a form with more HP keeps the damage already taken, and a fainted fighter stays fainted', () => {
  const { battle, rival } = duel(143, 718);
  rival.hp = rival.stats.hp - 10;
  changeForm(battle, rival, 'zygarde-complete');
  assert.equal(rival.hp, rival.stats.hp - 10);
  const fainted = duel(143, 718);
  fainted.rival.hp = 0;
  changeForm(fainted.battle, fainted.rival, 'zygarde-complete');
  assert.equal(fainted.rival.hp, 0);
});

test('going back to the base form restores the species types', () => {
  const { battle, rival } = duel(143, 555);
  changeForm(battle, rival, 'darmanitan-zen');
  assert.deepEqual(rival.types, ['fire', 'psychic']);
  changeForm(battle, rival, null);
  assert.deepEqual(rival.types, ['fire']);
});

test('a permanent form is the one the fighter returns to when it switches out', () => {
  const { battle, user } = withBench(718, 143);
  changeForm(battle, user, 'zygarde-complete', { permanent: true });
  const complete = { stats: user.stats, types: user.types, sprite: user.sprite };
  changeForm(battle, user, null);
  doSwitch(battle, { side: 0, slot: 0 }, 1);
  assert.deepEqual({ stats: user.stats, types: user.types, sprite: user.sprite }, complete);
  assert.equal(user.form, 'zygarde-complete');
});

test('breaking an Illusion reveals the fighter only once', () => {
  const { rival } = duel(143, 571);
  rival.volatiles.illusion = { name: 'Snorlax' } as any;
  rival.seenAs = { name: 'Snorlax' } as any;
  assert.equal(breakIllusion(rival), true);
  assert.equal(rival.volatiles.illusion, undefined);
  assert.equal(rival.seenAs, null);
  assert.equal(breakIllusion(rival), false);
});

test('Tailwind doubles the speed of its side', () => {
  const { battle, rival } = duel();
  const plain = speedOf(battle, rival);
  battle.sides[1].conds.tailwind = 4;
  assert.equal(speedOf(battle, rival), plain * 2);
});

test('Quick Feet speeds a paralyzed fighter up instead of slowing it down', () => {
  const { battle, rival } = duel();
  rival.ability = 'quick-feet';
  rival.status = { kind: 'par', turns: 0 };
  assert.equal(speedOf(battle, rival), rival.stats.spd * 1.5);
});

const matchup = (move: string, theirs: number, setUp: (state: ReturnType<typeof duel>) => void = () => {}) => {
  const state = duel(143, theirs);
  setUp(state);
  return typeEffectiveness(state.battle, inUse(move), state.user, state.rival);
};

test('Freeze-Dry hits Water super effectively on top of its other matchups', () => {
  assert.equal(matchup('freeze-dry', 134), 2);
  assert.equal(matchup('freeze-dry', 131), 1);
  assert.equal(matchup('freeze-dry', 143), 1);
});

test('a Flying type loses its Ground immunity to Thousand Arrows or once grounded, and only against Ground moves', () => {
  assert.equal(matchup('earthquake', 641), 0);
  assert.equal(matchup('thousand-arrows', 641), 1);
  assert.equal(matchup('earthquake', 641, ({ battle }) => (battle.field.rooms.gravity = 5)), 1);
  assert.equal(matchup('earthquake', 6, ({ rival }) => (rival.volatiles.smackedDown = true)), 2);
  assert.equal(matchup('earthquake', 77, ({ battle }) => (battle.field.rooms.gravity = 5)), 2);
  assert.equal(matchup('thunderbolt', 641, ({ battle }) => (battle.field.rooms.gravity = 5)), 2);
});

test('Foresight and Scrappy let Normal and Fighting moves hit Ghost types, and touch nothing else', () => {
  const foresight = ({ rival }: ReturnType<typeof duel>) => (rival.volatiles.foresight = true);
  const scrappy = ({ user }: ReturnType<typeof duel>) => (user.ability = 'scrappy');
  assert.equal(matchup('tackle', 94), 0);
  assert.equal(matchup('tackle', 94, foresight), 1);
  assert.equal(matchup('karate-chop', 94, foresight), 0.5);
  assert.equal(matchup('tackle', 94, scrappy), 1);
  assert.equal(matchup('karate-chop', 94, scrappy), 0.5);
  assert.equal(matchup('shadow-ball', 94, foresight), 2);
  assert.equal(matchup('karate-chop', 143, foresight), 2);
  assert.equal(matchup('tackle', 208, scrappy), 0.5);
});

test('Miracle Eye lets Psychic moves hit Dark types, and touches nothing else', () => {
  const miracleEye = ({ rival }: ReturnType<typeof duel>) => (rival.volatiles.miracleEye = true);
  assert.equal(matchup('psychic', 197), 0);
  assert.equal(matchup('psychic', 197, miracleEye), 1);
  assert.equal(matchup('psychic', 68, miracleEye), 2);
  assert.equal(matchup('karate-chop', 197, miracleEye), 2);
});

test('strong winds take away the Flying weaknesses and nothing else', () => {
  const winds = ({ battle }: ReturnType<typeof duel>) => (battle.field.weather = 'winds');
  assert.equal(matchup('rock-slide', 6), 4);
  assert.equal(matchup('rock-slide', 6, winds), 2);
  assert.equal(matchup('rock-slide', 77, winds), 2);
  assert.equal(matchup('vine-whip', 641, winds), 0.5);
});

test('Tar Shot doubles only what Fire moves do', () => {
  const tarShot = ({ rival }: ReturnType<typeof duel>) => (rival.volatiles.tarShot = true);
  assert.equal(matchup('flamethrower', 143, tarShot), 2);
  assert.equal(matchup('surf', 143, tarShot), 1);
});
