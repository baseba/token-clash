import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit } from './battle.js';
import type { BattleFighter } from './battle-types.js';
import { rng } from '../../shared/domain/random.js';
import { fighterAt } from './engine/state.js';
import { moveData } from './moves.js';
import { chooseOrder, estimateDamage } from './ai.js';

const mon = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, learned: moves, moveset: moves });

type Roster = [number, string[]][];

const pair = (mine: Roster, theirs: Roster) =>
  createBattle({
    id: 'plans',
    slots: 2,
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'A', entries: mine.map(([species, moves], index) => mon(`mine${index}`, species, moves)) },
      { trainerId: 'b', name: 'B', entries: theirs.map(([species, moves], index) => mon(`theirs${index}`, species, moves)) },
    ],
  });

const at = (side: number, slot: number) => ({ side, slot });
const LEFT_FOE = at(1, 0);
const RIGHT_FOE = at(1, 1);
const PARTNER = at(0, 1);

function reveal(battle, position, { ability, moves = [] }: { ability?: string; moves?: string[] }) {
  const fighter = fighterAt(battle, position);
  if (ability) {
    fighter.ability = ability;
    fighter.revealedAbilities.add(ability);
  }
  for (const move of moves) fighter.revealedMoves.add(move);
  return fighter;
}

test('from medium up, the AI heals a partner under half health with each move that heals a target', () => {
  const hurtPartner = (move: string) => {
    const battle = pair([[113, [move, 'leech-seed']], [143, ['tackle']]], [[143, ['tackle']], [143, ['tackle']]]);
    const partner = fighterAt(battle, PARTNER);
    partner.hp = Math.floor(partner.stats.hp * 0.3);
    return battle;
  };
  for (const move of ['heal-pulse', 'floral-healing', 'pollen-puff'])
    assert.deepEqual(chooseOrder(hurtPartner(move), 0, 'mid', () => 0)[0], { type: 'move', move: 0, aim: PARTNER }, move);
  assert.deepEqual(chooseOrder(hurtPartner('heal-pulse'), 0, 'easy', () => 0)[0], { type: 'move', move: 0, aim: LEFT_FOE });
});

test("from medium up, the AI does not use a spread move that every foe's ability or type absorbs", () => {
  const levitating = pair([[51, ['earthquake', 'growl']], [18, ['tackle']]], [[110, ['tackle']], [110, ['tackle']]]);
  reveal(levitating, LEFT_FOE, { ability: 'levitate' });
  reveal(levitating, RIGHT_FOE, { ability: 'levitate' });
  assert.deepEqual(chooseOrder(levitating, 0, 'mid', () => 0)[0], { type: 'move', move: 1 });
  const flying = () => pair([[51, ['earthquake', 'growl']], [18, ['tackle']]], [[18, ['tackle']], [142, ['tackle']]]);
  assert.deepEqual(chooseOrder(flying(), 0, 'mid', () => 0)[0], { type: 'move', move: 1 });
  assert.deepEqual(chooseOrder(flying(), 0, 'easy', () => 0)[0], { type: 'move', move: 0 }, 'the easy AI does not check');
});

test('a spread move that exactly knocks out one foe and hurts the other beats a single knock out', () => {
  const order = (leftHealth: number) => {
    const battle = pair([[143, ['earthquake', 'body-slam']], [18, ['splash']]], [[65, ['psychic']], [65, ['psychic']]]);
    fighterAt(battle, at(0, 0)).stats.atk = 157;
    fighterAt(battle, LEFT_FOE).hp = leftHealth;
    return chooseOrder(battle, 0, 'mid', () => 0)[0];
  };
  assert.deepEqual(order(74), { type: 'move', move: 0 }, 'Earthquake deals exactly 74 to each foe');
  assert.deepEqual(order(75), { type: 'move', move: 1, aim: LEFT_FOE });
});

test('the hard AI still sets up against foes that cannot hurt it', () => {
  const battle = pair([[94, ['swords-dance', 'leech-seed']], [143, ['tackle']]], [[143, ['tackle']], [143, ['tackle']]]);
  reveal(battle, LEFT_FOE, { moves: ['tackle'] });
  reveal(battle, RIGHT_FOE, { moves: ['tackle'] });
  assert.deepEqual(chooseOrder(battle, 0, 'hard', () => 0.99)[0], { type: 'move', move: 0 });
});

test("the AI fears the foe that can hurt it, not the one whose attack its ability absorbs", () => {
  const battle = pair([[94, ['swords-dance', 'leech-seed']], [143, ['tackle']]], [[51, ['earthquake']], [65, ['psychic']]]);
  fighterAt(battle, at(0, 0)).ability = 'levitate';
  reveal(battle, LEFT_FOE, { moves: ['earthquake'] });
  reveal(battle, RIGHT_FOE, { moves: ['psychic'] });
  assert.deepEqual(chooseOrder(battle, 0, 'mid', () => 0.99)[0], { type: 'move', move: 1, aim: LEFT_FOE });
});

test('between two foes that hit as hard, the hard AI answers the first one', () => {
  const battle = pair([[143, ['tackle']], [143, ['tackle']], [9, ['surf']]], [[6, ['flamethrower']], [6, ['flamethrower']]]);
  reveal(battle, LEFT_FOE, { moves: ['flamethrower'] });
  reveal(battle, RIGHT_FOE, { moves: ['flamethrower'] }).hp = 1;
  fighterAt(battle, at(0, 0)).hp = 20;
  assert.deepEqual(chooseOrder(battle, 0, 'hard', () => 0.99)[0], { type: 'switch', to: 2 }, 'both foes knock it out, and the tie goes to the left one');
});

test('the AI does not use a move for its partner when the partner is down', () => {
  for (const move of ['aromatic-mist', 'acupressure']) {
    const battle = pair([[113, [move, 'growl']], [143, ['tackle']]], [[143, ['tackle']], [143, ['tackle']]]);
    fighterAt(battle, PARTNER).hp = 0;
    assert.deepEqual(chooseOrder(battle, 0, 'mid', () => 0), [{ type: 'move', move: 1 }], move);
  }
});

test('two attackers do not share a foe that the faster one knocks out exactly, but share one that only the slower one does', () => {
  const aims = (mine: Roster) => {
    const battle = pair(mine, [[143, ['tackle']], [143, ['tackle']]]);
    fighterAt(battle, LEFT_FOE).hp = 40;
    return chooseOrder(battle, 0, 'mid', () => 0.99).map((action) => (action.type === 'move' ? action.aim : null));
  };
  assert.deepEqual(aims([[143, ['dragon-rage']], [143, ['dragon-rage']]]), [LEFT_FOE, RIGHT_FOE]);
  assert.deepEqual(aims([[135, ['dragon-rage']], [143, ['tackle']]]), [LEFT_FOE, RIGHT_FOE], 'fast Jolteon knocks it out first');
  assert.deepEqual(aims([[143, ['dragon-rage']], [135, ['tackle']]]), [LEFT_FOE, LEFT_FOE], 'fast Jolteon hits before slow Snorlax knocks it out');
  assert.deepEqual(aims([[135, ['tackle']], [143, ['dragon-rage']]]), [LEFT_FOE, LEFT_FOE]);
});

test("an attack the foe's ability absorbs never counts as a knock out when two attackers pick their foe", () => {
  const battle = pair([[135, ['thunderbolt']], [135, ['thunderbolt']]], [[135, ['tackle']], [135, ['tackle']]]);
  reveal(battle, LEFT_FOE, { ability: 'volt-absorb' }).hp = 10;
  reveal(battle, RIGHT_FOE, { ability: 'volt-absorb' }).hp = 10;
  assert.deepEqual(chooseOrder(battle, 0, 'mid', () => 0.99), [{ type: 'move', move: 0, aim: LEFT_FOE }, { type: 'move', move: 0, aim: LEFT_FOE }]);
});

test('two fighters in trouble do not both switch to the one fighter left on the bench', () => {
  const battle = pair([[3, ['vine-whip']], [3, ['vine-whip']], [9, ['surf']]], [[6, ['flamethrower']], [6, ['flamethrower']]]);
  for (const slot of [0, 1]) {
    reveal(battle, at(1, slot), { moves: ['flamethrower'] });
    fighterAt(battle, at(0, slot)).hp = 30;
  }
  assert.deepEqual(chooseOrder(battle, 0, 'hard', () => 0.99), [{ type: 'switch', to: 2 }, { type: 'move', move: 0, aim: LEFT_FOE }]);
});

test('two attack plans make one order with both attacks', () => {
  const battle = pair([[68, ['cross-chop']], [68, ['cross-chop']]], [[143, ['tackle']], [143, ['tackle']]]);
  const order = chooseOrder(battle, 0, 'mid', () => 0);
  assert.deepEqual(order.map((action) => action.type), ['move', 'move']);
});

test('with nothing to tell two orders apart, the very hard AI keeps the first one it planned', () => {
  const battle = pair([[143, ['sand-attack']], [143, ['splash']]], [[143, ['splash']], [143, ['splash']]]);
  reveal(battle, LEFT_FOE, { moves: ['splash'] });
  reveal(battle, RIGHT_FOE, { moves: ['splash'] });
  assert.deepEqual(chooseOrder(battle, 0, 'veryhard', () => 0), [{ type: 'move', move: 0, aim: LEFT_FOE }, { type: 'move', move: 0 }]);
});

test('from medium up, the AI does not count on both Dragon Darts to knock out a foe when one of them goes to its partner', () => {
  const [dragapult, clefable, snorlax] = [887, 36, 143];
  const firstAction = (partner: number, change: (partner: BattleFighter) => void = () => {}) => {
    const battle = pair([[dragapult, ['dragon-darts', 'dragon-claw']], [snorlax, ['splash']]], [[snorlax, ['splash']], [partner, ['splash']]]);
    const target = fighterAt(battle, LEFT_FOE);
    target.hp = Math.floor(estimateDamage(battle, fighterAt(battle, at(0, 0)), target, moveData('dragon-claw')));
    change(fighterAt(battle, RIGHT_FOE));
    return chooseOrder(battle, 0, 'mid', () => 0)[0];
  };
  const [darts, claw] = [{ type: 'move', move: 0, aim: LEFT_FOE }, { type: 'move', move: 1, aim: LEFT_FOE }];
  assert.deepEqual(firstAction(snorlax), claw, 'Dragon Claw knocks the foe out exactly, and one dart does not');
  assert.deepEqual(firstAction(clefable), darts, 'both darts land on the foe beside a Fairy type, and knock it out too');
  assert.deepEqual(firstAction(snorlax, (partner) => (partner.hp = 0)), darts);
});

const PIVOT_MOVES = ['u-turn', 'x-scissor'];

test('the very hard AI plays the turn on after U-turn, so it stays in when the Earthquake that follows would knock out whoever comes in', () => {
  const battle = pair([[123, PIVOT_MOVES], [143, ['splash']], [135, ['thunderbolt']], [26, ['thunderbolt']]], [[76, ['earthquake']], [130, ['splash']]]);
  reveal(battle, LEFT_FOE, { moves: ['earthquake'] });
  reveal(battle, RIGHT_FOE, { moves: ['splash'] });
  assert.deepEqual(chooseOrder(battle, 0, 'veryhard', () => 0)[0], { type: 'move', move: 1, aim: LEFT_FOE }, 'Earthquake misses Scyther, but not the Jolteon or Raichu that would take its place');
});

test('the very hard AI leaves with U-turn counting on the fighter it would send in, the one that resists the Ice Beam aimed at its slot', () => {
  const battle = pair([[123, PIVOT_MOVES], [143, ['body-slam']], [149, ['dragon-claw']], [87, ['surf']]], [[131, ['ice-beam']], [143, ['splash']]]);
  reveal(battle, LEFT_FOE, { moves: ['ice-beam'] });
  reveal(battle, RIGHT_FOE, { moves: ['splash'] });
  assert.deepEqual(chooseOrder(battle, 0, 'veryhard', () => 0)[0], { type: 'move', move: 0, aim: RIGHT_FOE }, 'Ice Beam hurts Scyther badly and would knock out the Dragonite first on the bench, but barely hurts Dewgong');
});

test('the very hard AI still plays the turn out while a foe holds its fighter in a binding move, infatuated or trapped', () => {
  const held = (hold: (scyther: BattleFighter, lapras: BattleFighter) => void) => {
    const battle = pair([[123, PIVOT_MOVES], [143, ['body-slam']], [87, ['surf']], [91, ['surf']]], [[131, ['ice-beam']], [143, ['splash']]]);
    reveal(battle, RIGHT_FOE, { moves: ['splash'] });
    hold(fighterAt(battle, at(0, 0)), reveal(battle, LEFT_FOE, { moves: ['ice-beam'] }));
    return chooseOrder(battle, 0, 'veryhard', () => 0)[0];
  };
  const leaves = { type: 'move', move: 0, aim: RIGHT_FOE };
  assert.deepEqual(held((scyther, lapras) => (scyther.volatiles.bound = { turns: 4, by: lapras, move: 'wrap' })), leaves, 'bound');
  assert.deepEqual(held((scyther, lapras) => (scyther.volatiles.attract = lapras)), leaves, 'infatuated');
  assert.deepEqual(held((scyther, lapras) => (scyther.volatiles.trappedBy = lapras)), leaves, 'trapped');
});

test('the very hard AI stops a line at a knock out, before the fighter that would replace the foe comes in, so Stealth Rock waiting for it changes nothing', () => {
  const battle = pair([[68, ['brick-break']], [143, ['splash']]], [[143, ['splash']], [143, ['splash']], [6, ['splash']]]);
  reveal(battle, LEFT_FOE, { moves: ['splash'] }).hp = 1;
  reveal(battle, RIGHT_FOE, { moves: ['splash'] });
  const [, , charizard] = battle.sides[1].team;
  charizard.seen = true;
  const withoutRocks = chooseOrder(battle, 0, 'veryhard', () => 0);
  battle.sides[1].hazards.stealthrock = true;
  assert.deepEqual(chooseOrder(battle, 0, 'veryhard', () => 0), withoutRocks, 'the rocks would take half of the Charizard that comes in for the foe at 1 HP, once the turn is over');
});

test('the very hard AI finishes a foe left at 1 HP instead of sending both attacks at the healthy one', () => {
  const battle = pair([[143, ['body-slam']], [143, ['body-slam']]], [[143, ['body-slam']], [6, ['flamethrower']], [143, ['tackle']]]);
  reveal(battle, LEFT_FOE, { moves: ['body-slam'] });
  reveal(battle, RIGHT_FOE, { moves: ['flamethrower'] }).hp = 1;
  assert.deepEqual(chooseOrder(battle, 0, 'veryhard', () => 0), [{ type: 'move', move: 0, aim: LEFT_FOE }, { type: 'move', move: 0, aim: RIGHT_FOE }]);
});

test('the very hard AI finishes a foe left at 1 HP rather than take three quarters of the health of a healthy one', () => {
  const battle = pair([[135, ['thunderbolt']], [143, ['splash']]], [[9, ['splash']], [143, ['splash']]]);
  reveal(battle, LEFT_FOE, { moves: ['splash'] });
  reveal(battle, RIGHT_FOE, { moves: ['splash'] }).hp = 1;
  assert.deepEqual(chooseOrder(battle, 0, 'veryhard', () => 0)[0], { type: 'move', move: 0, aim: RIGHT_FOE }, 'Thunderbolt takes about 75% from the healthy Blastoise');
});

test('the very hard AI plays the same whatever waits on the bench the rival has not shown, even when a U-turn would bring it in', () => {
  const orderAgainst = (hidden: number) => {
    const battle = pair([[80, ['thunderbolt', 'surf']], [143, ['splash']]], [[123, ['u-turn']], [143, ['splash']], [hidden, ['splash']]]);
    reveal(battle, LEFT_FOE, { moves: ['u-turn'] });
    reveal(battle, RIGHT_FOE, { moves: ['splash'] });
    return chooseOrder(battle, 0, 'veryhard', () => 0);
  };
  const [gyarados, rhydon] = [130, 112];
  assert.deepEqual(orderAgainst(gyarados), orderAgainst(rhydon), 'Thunderbolt would knock out a Gyarados that came in for Scyther and do nothing to a Rhydon');
});

test('the very hard AI drags a foe onto its Stealth Rock with the second fighter of the pair too', () => {
  const second = (rocks: boolean) => {
    const battle = pair([[143, ['splash']], [143, ['dragon-rage', 'roar']]], [[143, ['splash']], [143, ['splash']], [6, ['splash']]]);
    reveal(battle, LEFT_FOE, { moves: ['splash'] });
    reveal(battle, RIGHT_FOE, { moves: ['splash'] });
    battle.sides[1].hazards.stealthrock = rocks;
    return chooseOrder(battle, 0, 'veryhard', () => 0)[1];
  };
  assert.deepEqual(second(true), { type: 'move', move: 1, aim: LEFT_FOE });
  assert.deepEqual(second(false), { type: 'move', move: 0, aim: LEFT_FOE });
});

const CHARGE_OR_WIN: Roster = [[3, ['solar-beam', 'dragon-rage']], [143, ['splash']]];
const TWO_SNORLAX: Roster = [[143, ['splash']], [143, ['splash']]];

function lastFoeAt30(battle, side: number) {
  fighterAt(battle, at(side, 0)).hp = 0;
  reveal(battle, at(side, 1), { moves: ['splash'] }).hp = 30;
  return at(side, 1);
}

test('the very hard AI takes the knock out that wins the battle this turn over a stronger attack that has to charge first', () => {
  const battle = pair(CHARGE_OR_WIN, TWO_SNORLAX);
  const lastFoe = lastFoeAt30(battle, 1);
  assert.deepEqual(chooseOrder(battle, 0, 'veryhard', () => 0)[0], { type: 'move', move: 1, aim: lastFoe }, 'Dragon Rage takes 40');
  assert.deepEqual(chooseOrder(battle, 0, 'hard', () => 0)[0], { type: 'move', move: 0, aim: lastFoe }, 'the hard AI does not play the turn out, and its plan likes Solar Beam more');
});

test('a doubles search that breaks mid-turn leaves the very hard AI with the order it planned', () => {
  const battle = pair(CHARGE_OR_WIN, TWO_SNORLAX);
  const lastFoe = lastFoeAt30(battle, 1);
  const snorlax = fighterAt(battle, lastFoe);
  snorlax.moves[0] = { ...snorlax.moves[0], flags: null };
  assert.deepEqual(chooseOrder(battle, 0, 'veryhard', () => 0)[0], { type: 'move', move: 0, aim: lastFoe }, 'the engine cannot play a move without flags, and the plan likes Solar Beam more than the Dragon Rage that wins');
});

test('the very hard AI finds the same winning knock out from the second side, after the first side has chosen', () => {
  const battle = pair(TWO_SNORLAX, CHARGE_OR_WIN);
  const lastFoe = lastFoeAt30(battle, 0);
  submit(battle, 0, { type: 'move', move: 0 });
  assert.deepEqual(chooseOrder(battle, 1, 'veryhard', () => 0)[0], { type: 'move', move: 1, aim: lastFoe });
});

test('the very hard AI braces for the four replies the rival is likeliest to make, not for a Protect it ranks under them', () => {
  const battle = pair([[68, ['seismic-toss']], [143, ['splash']]], [[65, ['dragon-rage']], [143, ['dragon-rage', 'protect']]]);
  reveal(battle, LEFT_FOE, { moves: ['dragon-rage'] });
  reveal(battle, RIGHT_FOE, { moves: ['dragon-rage', 'protect'] }).hp = 90;
  assert.deepEqual(chooseOrder(battle, 0, 'veryhard', () => 0)[0], { type: 'move', move: 0, aim: RIGHT_FOE }, 'Seismic Toss takes 100: it knocks out the Snorlax at 90 HP unless Snorlax protects itself, and takes two fifths of the health of Alakazam');
});

test('the very hard AI plays out the three plans it scores highest for a fighter and no fourth, so it never tries Thunderbolt on its own Volt Absorb partner', () => {
  const battle = pair([[135, ['thunderbolt', 'tackle']], [135, ['splash']]], [[242, ['splash']], [242, ['splash']]]);
  reveal(battle, LEFT_FOE, { moves: ['splash'] });
  reveal(battle, RIGHT_FOE, { moves: ['splash'] });
  const partner = fighterAt(battle, PARTNER);
  partner.ability = 'volt-absorb';
  partner.hp = Math.floor(partner.stats.hp * 0.3);
  const [first] = chooseOrder(battle, 0, 'veryhard', () => 0);
  assert.equal(first.type === 'move' && first.aim?.side, 1, 'healing the partner a quarter of its health would beat any hit on a Blissey, and the plans rank it last');
});

test('when two orders play out a hair apart, the very hard AI lets the scores it planned them with decide', () => {
  const battle = pair([[143, ['dragon-rage']], [143, ['splash']]], [[68, ['dragon-rage']], [149, ['splash']]]);
  reveal(battle, LEFT_FOE, { moves: ['dragon-rage'] });
  reveal(battle, RIGHT_FOE, { moves: ['splash'] });
  fighterAt(battle, at(0, 0)).hp = 30;
  assert.deepEqual(chooseOrder(battle, 0, 'veryhard', () => 0)[0], { type: 'move', move: 0, aim: RIGHT_FOE }, 'Dragon Rage takes 40 of 321 from Machamp and 40 of 323 from Dragonite, and Machamp is the one about to knock Snorlax out');
});
