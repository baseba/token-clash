import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoAction, BATTLE_SIZE, choices, createBattle, forcedOrder, moveWillFail, needsAction, PARTNER_SIZE, STRUGGLE_MOVE, submit, timeOut, validActions } from './battle.js';
import type { Action, BattleState } from './battle-types.js';
import { rng } from '../../shared/domain/random.js';
import { fighterAt } from './engine/state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[], extra: object = {}): any => ({ id: `c${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });
const snorlax = (moves = ['splash']) => mon(143, moves, { abilityChoice: 'thick-fat' });

const singles = (mine: unknown, theirs: unknown, random: () => number = rng(1)) =>
  createBattle({ id: 'choices', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [mine].flat() as any }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() as any }] });
const doubles = (mine: unknown[], theirs: unknown[]) =>
  createBattle({ id: 'aims', slots: 2, random: rng(1), sides: [{ trainerId: 'a', name: 'Ana', entries: mine as any }, { trainerId: 'b', name: 'Beto', entries: theirs as any }] });

const lead = (battle: BattleState, side: number) => fighterAt(battle, { side, slot: 0 });
const use = (battle: BattleState, side: number, key: string): Action => ({ type: 'move', move: lead(battle, side).moves.findIndex((move) => move.key === key) });
const turn = (battle: BattleState, mine: Action, theirs: Action) => {
  submit(battle, 0, mine);
  return submit(battle, 1, theirs) ?? [];
};
const offered = (battle: BattleState, side: number): string[] =>
  validActions(battle, side).map((action) => (action.type === 'switch' ? `switch ${action.to}` : action.move === STRUGGLE_MOVE ? 'struggle' : lead(battle, side).moves[action.move].key));
const sequence = (...values: number[]) => {
  let next = 0;
  return () => values[next++ % values.length];
};

test('a singles side fields three Pokémon even when its trainer brings six', () => {
  const six = [143, 25, 6, 9, 3, 94].map((id) => mon(id, ['splash']));
  const battle = singles(six, six.map((entry) => ({ ...entry, id: `${entry.id}-rival` })));
  assert.deepEqual(battle.sides.map((side) => side.team.length), [BATTLE_SIZE, BATTLE_SIZE]);
});

test('in a duo, each partner fields three Pokémon even when they bring six', () => {
  const six = () => [143, 25, 6, 9, 3, 94].map((id) => mon(id, ['splash']));
  const battle = createBattle({
    id: 'duo',
    slots: 2,
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: six(), partner: { trainerId: 'c', name: 'Carla', entries: six() } },
      { trainerId: 'b', name: 'Beto', entries: six(), partner: { trainerId: 'd', name: 'Dani', entries: six() } },
    ],
  });
  assert.deepEqual(battle.sides.map((side) => side.team.length), [2 * PARTNER_SIZE, 2 * PARTNER_SIZE]);
});

test('the intro holds what the leads do on entry, and the first turn does not repeat it', () => {
  const battle = singles(mon(130, ['splash'], { abilityChoice: 'intimidate' }), snorlax());
  assert.deepEqual(battle.intro.map((event) => event.type), ['ability', 'boost']);
  const firstTurn = turn(battle, use(battle, 0, 'splash'), use(battle, 1, 'splash'));
  assert.ok(!firstTurn.some((event) => event.type === 'ability' || event.type === 'boost'));
});

test('a Castform whose rain ends goes back to its own Normal type', () => {
  const battle = singles(mon(351, ['rain-dance', 'splash'], { abilityChoice: 'forecast' }), snorlax());
  const castform = lead(battle, 0);
  turn(battle, use(battle, 0, 'rain-dance'), use(battle, 1, 'splash'));
  assert.deepEqual(castform.types, ['water']);
  for (let turns = 0; battle.field.weather && turns < 8; turns++) turn(battle, use(battle, 0, 'splash'), use(battle, 1, 'splash'));
  assert.deepEqual(castform.types, ['normal']);
});

test('a Ghost-type escapes Shadow Tag while anything else stays trapped', () => {
  const tagger = () => mon(202, ['splash'], { abilityChoice: 'shadow-tag' });
  const ghost = singles([mon(94, ['splash']), snorlax()], tagger());
  assert.deepEqual(offered(ghost, 0), ['splash', 'switch 1']);
  const trapped = singles([snorlax(), mon(94, ['splash'])], tagger());
  assert.deepEqual(offered(trapped, 0), ['splash']);
});

test('a Ghost-type rooted by its own Ingrain can still switch out, unlike other types', () => {
  const rooted = (first: unknown) => {
    const battle = singles([first, mon(25, ['splash'])], snorlax());
    turn(battle, use(battle, 0, 'ingrain'), use(battle, 1, 'splash'));
    return offered(battle, 0);
  };
  assert.ok(rooted(mon(94, ['ingrain'])).includes('switch 1'));
  assert.ok(!rooted(snorlax(['ingrain'])).includes('switch 1'));
});

test('Spit Up is only offered once something is stockpiled', () => {
  const battle = singles(snorlax(['spit-up', 'stockpile']), snorlax());
  assert.deepEqual(offered(battle, 0), ['stockpile']);
  turn(battle, use(battle, 0, 'stockpile'), use(battle, 1, 'splash'));
  assert.deepEqual(offered(battle, 0), ['spit-up', 'stockpile']);
});

test('a disabled move is not offered, and sending it anyway is refused', () => {
  const battle = singles(mon(25, ['disable', 'splash']), snorlax(['tackle', 'splash']));
  const tackle = use(battle, 1, 'tackle');
  turn(battle, use(battle, 0, 'splash'), tackle);
  turn(battle, use(battle, 0, 'disable'), use(battle, 1, 'splash'));
  assert.deepEqual(offered(battle, 1), ['splash']);
  assert.throws(() => submit(battle, 1, tackle), /Acción inválida/);
});

test('Gigaton Hammer is not offered right after it was used, while another move is', () => {
  const battle = singles(mon(959, ['gigaton-hammer', 'tackle']), snorlax());
  lead(battle, 1).hp = lead(battle, 1).stats.hp = 100_000;
  turn(battle, use(battle, 0, 'gigaton-hammer'), use(battle, 1, 'splash'));
  assert.deepEqual(offered(battle, 0), ['tackle']);
  turn(battle, use(battle, 0, 'tackle'), use(battle, 1, 'splash'));
  assert.deepEqual(offered(battle, 0), ['gigaton-hammer', 'tackle']);
});

test('Gorilla Tactics stops locking the move in once the ability is suppressed', () => {
  const battle = singles(snorlax(['tackle', 'splash']), snorlax(['gastro-acid', 'splash']));
  lead(battle, 0).ability = 'gorilla-tactics';
  turn(battle, use(battle, 0, 'tackle'), use(battle, 1, 'splash'));
  assert.deepEqual(offered(battle, 0), ['tackle']);
  turn(battle, use(battle, 0, 'tackle'), use(battle, 1, 'gastro-acid'));
  assert.deepEqual(offered(battle, 0), ['tackle', 'splash']);
});

for (const limit of ['torment', 'disable']) {
  test(`Gorilla Tactics leaves only Struggle while ${limit} bars the move it locked in`, () => {
    const battle = singles(snorlax(['tackle', 'splash']), snorlax([limit, 'splash']));
    lead(battle, 0).ability = 'gorilla-tactics';
    turn(battle, use(battle, 0, 'tackle'), use(battle, 1, limit));
    assert.deepEqual(offered(battle, 0), ['struggle']);
  });
}

test('Gorilla Tactics locks in the first move used, not a Struggle before it', () => {
  const battle = singles(snorlax(['tackle', 'splash']), snorlax());
  const ape = lead(battle, 0);
  ape.ability = 'gorilla-tactics';
  ape.pp = { tackle: 0, splash: 0 };
  turn(battle, { type: 'move', move: STRUGGLE_MOVE }, use(battle, 1, 'splash'));
  ape.pp = { tackle: 5, splash: 5 };
  assert.deepEqual(offered(battle, 0), ['tackle', 'splash']);
  turn(battle, use(battle, 0, 'splash'), use(battle, 1, 'splash'));
  assert.deepEqual(offered(battle, 0), ['splash']);
});

for (const [called, forcedTurns] of [['rollout', 1], ['uproar', 2]] as const) {
  test(`Gorilla Tactics, locked on Assist, fails the ${called} it called on each turn that forces it, then uses Assist again`, () => {
    const battle = singles([snorlax(['assist', 'splash']), snorlax([called])], snorlax(), () => 0);
    lead(battle, 0).ability = 'gorilla-tactics';
    const foe = lead(battle, 1);
    foe.hp = foe.stats.hp = 100_000;
    const assist = use(battle, 0, 'assist');
    turn(battle, assist, use(battle, 1, 'splash'));
    const afterTheCall = foe.hp;
    assert.ok(afterTheCall < foe.stats.hp);
    let failed = 0;
    while (forcedOrder(battle, 0)) {
      const events = turn(battle, assist, use(battle, 1, 'splash'));
      assert.deepEqual(events.flatMap((event) => (event.type === 'cant' ? [event.reason] : [])), ['gorillaTactics']);
      failed += 1;
    }
    assert.equal(failed, forcedTurns);
    assert.equal(foe.hp, afterTheCall);
    assert.deepEqual(offered(battle, 0), ['assist', 'switch 1']);
    turn(battle, assist, use(battle, 1, 'splash'));
    assert.ok(foe.hp < afterTheCall);
  });
}

test('Gorilla Tactics drops its lock when the Neutralizing Gas holding it back leaves before its holder moves', () => {
  const battle = singles(snorlax(['tackle', 'pound']), [snorlax(), snorlax()]);
  lead(battle, 0).ability = 'gorilla-tactics';
  battle.sides[1].team[1].ability = 'neutralizing-gas';
  turn(battle, use(battle, 0, 'tackle'), use(battle, 1, 'splash'));
  turn(battle, use(battle, 0, 'tackle'), { type: 'switch', to: 1 });
  assert.deepEqual(offered(battle, 0), ['tackle', 'pound']);
  const events = turn(battle, use(battle, 0, 'pound'), { type: 'switch', to: 0 });
  assert.deepEqual(events.filter((event) => event.type === 'cant'), []);
  assert.deepEqual(offered(battle, 0), ['pound']);
});

test('Gorilla Tactics drops its lock when Neutralizing Gas leaves after its holder moved', () => {
  const battle = singles(snorlax(['tackle', 'pound']), [snorlax(), snorlax(['u-turn'])]);
  lead(battle, 0).ability = 'gorilla-tactics';
  battle.sides[1].team[1].ability = 'neutralizing-gas';
  lead(battle, 0).stats.spd = 999;
  turn(battle, use(battle, 0, 'tackle'), use(battle, 1, 'splash'));
  turn(battle, use(battle, 0, 'tackle'), { type: 'switch', to: 1 });
  turn(battle, use(battle, 0, 'pound'), use(battle, 1, 'u-turn'));
  assert.equal(lead(battle, 1), battle.sides[1].team[0]);
  assert.deepEqual(offered(battle, 0), ['tackle', 'pound']);
});

test('in doubles, Gorilla Tactics drops its lock when the Neutralizing Gas user faints before its holder moves', () => {
  const battle = doubles([snorlax(['tackle', 'pound']), snorlax()], [snorlax(), snorlax(['tackle'])]);
  const splash = { type: 'move', move: 0 } as const;
  const [gasUser, itsAlly] = [lead(battle, 1), fighterAt(battle, { side: 1, slot: 1 })];
  lead(battle, 0).ability = 'gorilla-tactics';
  itsAlly.stats.spd = 999;
  submit(battle, 0, { type: 'move', move: 0, aim: { side: 1, slot: 1 } }, splash);
  submit(battle, 1, splash, { type: 'move', move: 0, aim: { side: 0, slot: 1 } });
  Object.assign(gasUser, { ability: 'neutralizing-gas', hp: 1 });
  submit(battle, 0, { type: 'move', move: 1, aim: { side: 1, slot: 1 } }, splash);
  const events = submit(battle, 1, splash, { type: 'move', move: 0, aim: { side: 1, slot: 0 } }) ?? [];
  assert.ok(gasUser.fainted);
  assert.deepEqual(events.filter((event) => event.type === 'cant'), []);
  assert.deepEqual(choices(battle, 0)[0].actions, [{ type: 'move', move: 1 }]);
});

test('Gorilla Tactics starts without a lock when Skill Swap gives the ability back', () => {
  const battle = singles(snorlax(['tackle', 'pound']), snorlax(['skill-swap', 'splash']));
  lead(battle, 0).ability = 'gorilla-tactics';
  lead(battle, 1).stats.spd = 999;
  turn(battle, use(battle, 0, 'tackle'), use(battle, 1, 'splash'));
  turn(battle, use(battle, 0, 'tackle'), use(battle, 1, 'skill-swap'));
  assert.deepEqual(offered(battle, 0), ['tackle', 'pound']);
  const events = turn(battle, use(battle, 0, 'pound'), use(battle, 1, 'skill-swap'));
  assert.deepEqual(events.filter((event) => event.type === 'cant'), []);
  assert.deepEqual(offered(battle, 0), ['pound']);
});

test('Gorilla Tactics starts without a lock when Wandering Spirit swaps the ability back', () => {
  const battle = singles(snorlax(['tackle', 'swift']), [snorlax(), snorlax(['tackle'])]);
  lead(battle, 0).ability = 'gorilla-tactics';
  battle.sides[1].team[1].ability = 'wandering-spirit';
  turn(battle, use(battle, 0, 'tackle'), use(battle, 1, 'splash'));
  turn(battle, use(battle, 0, 'tackle'), { type: 'switch', to: 1 });
  assert.deepEqual([lead(battle, 0).ability, lead(battle, 1).ability], ['wandering-spirit', 'gorilla-tactics']);
  lead(battle, 1).stats.spd = 999;
  const events = turn(battle, use(battle, 0, 'swift'), use(battle, 1, 'tackle'));
  assert.equal(lead(battle, 0).ability, 'gorilla-tactics');
  assert.deepEqual(events.filter((event) => event.type === 'cant'), []);
  assert.deepEqual(offered(battle, 0), ['swift']);
});

test('a Pokémon that faints while it must recharge leaves its replacement to the trainer', () => {
  const battle = singles([mon(25, ['hyper-beam']), snorlax()], snorlax(['tackle']));
  lead(battle, 0).hp = 1;
  turn(battle, use(battle, 0, 'hyper-beam'), use(battle, 1, 'tackle'));
  assert.equal(lead(battle, 0).volatiles.mustRecharge, 0);
  assert.equal(battle.phase, 'replace');
  assert.equal(forcedOrder(battle, 0), null);
  assert.deepEqual(validActions(battle, 0), [{ type: 'switch', to: 1 }]);
});

test('only a switch to a benched Pokémon or a move from the list is accepted', () => {
  const battle = singles([snorlax(), mon(25, ['splash'])], snorlax());
  assert.throws(() => submit(battle, 0, { type: 'switch', to: 0 }), /Acción inválida/);
  assert.throws(() => submit(battle, 0, { type: 'switch', to: 5 }), /Acción inválida/);
  assert.throws(() => submit(battle, 0, { type: 'move', move: 3 }), /Acción inválida/);
  assert.equal(submit(battle, 0, { type: 'switch', to: 1 }), null);
});

test('in doubles, only a move with more than one possible target asks where to aim', () => {
  const battle = doubles([mon(36, ['heal-pulse', 'aromatic-mist']), snorlax(), snorlax()], [snorlax(), snorlax()]);
  const [first] = choices(battle, 0);
  assert.deepEqual(first.aims.map((aim) => aim.move), [0]);
  assert.equal(first.aims[0].options.length, 3);
});

test('in doubles, a support move aimed at the ally helps the ally, one aimed at a rival helps that rival, and the move shows where it went', () => {
  for (const [aim, shown] of [[{ side: 0, slot: 1 }, 'self'], [{ side: 1, slot: 0 }, 'foe']] as const) {
    const battle = doubles([mon(36, ['decorate']), snorlax()], [snorlax(), snorlax()]);
    submit(battle, 0, { type: 'move', move: 0, aim }, { type: 'move', move: 0 });
    const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
    const raised = events.flatMap((event) => (event.type === 'boost' && event.by > 0 ? [[event.side, event.slot]] : []));
    assert.deepEqual(raised, [[aim.side, aim.slot], [aim.side, aim.slot]], `aimed at ${shown}`);
    const decorate = events.find((event) => event.type === 'move' && event.side === 0 && event.slot === 0);
    assert.equal(decorate?.type === 'move' && decorate.target, shown);
  }
});

test('in doubles, an aim the move cannot reach, or one on a move that takes none, is refused', () => {
  const battle = doubles([mon(36, ['heal-pulse', 'earthquake']), snorlax(), snorlax(), snorlax()], [snorlax(), snorlax()]);
  const splash = { type: 'move', move: 0 } as const;
  assert.throws(() => submit(battle, 0, { type: 'move', move: 0, aim: { side: 0, slot: 0 } }, splash), /Acción inválida/);
  assert.throws(() => submit(battle, 0, { type: 'move', move: 1, aim: { side: 1, slot: 0 } }, splash), /Acción inválida/);
  assert.throws(() => submit(battle, 0, { type: 'switch', to: 2 }, { type: 'switch', to: 2 }), /Acción inválida/);
});

test('when time runs out only the late side gets an automatic action, and the turn resolves', () => {
  const battle = singles(snorlax(['tackle']), snorlax(['tackle', 'splash']));
  submit(battle, 1, use(battle, 1, 'splash'));
  const events = timeOut(battle);
  assert.equal(events[0].type, 'turn');
  assert.ok(events.some((event) => event.type === 'move' && event.side === 0 && event.move === lead(battle, 0).moves[0].name));
  assert.ok(events.some((event) => event.type === 'move' && event.side === 1));
  assert.equal(battle.turn, 2);
  assert.ok(needsAction(battle, 0) && needsAction(battle, 1));
});

test('a side that already chose cannot send an empty choice', () => {
  const battle = singles(snorlax(), snorlax());
  submit(battle, 0, use(battle, 0, 'splash'));
  assert.throws(() => submit(battle, 0), /Acción inválida/);
});

test('when both sides are late, both get an automatic action', () => {
  const battle = singles(snorlax(['tackle']), snorlax(['tackle']));
  const events = timeOut(battle);
  assert.equal(events[0].type, 'turn');
  assert.deepEqual(events.filter((event) => event.type === 'move').map((event) => 'side' in event && event.side).sort(), [0, 1]);
  assert.equal(battle.turn, 2);
});

const autoPick = (moves: string[], { user = 143, foe = 143, random = (): number => 0.5 }: { user?: number; foe?: number; random?: () => number } = {}): string => {
  const battle = singles(mon(user, moves), mon(foe, ['splash']));
  battle.random = random;
  const action = autoAction(battle, 0);
  assert.equal(action?.type, 'move');
  return lead(battle, 0).moves[(action as { move: number }).move].key;
};

test('the automatic action picks the attack that hits hardest', () => {
  assert.equal(autoPick(['growl', 'thunderbolt'], { user: 25, foe: 7 }), 'thunderbolt');
  assert.equal(autoPick(['tackle', 'body-slam']), 'body-slam');
  assert.equal(autoPick(['ice-beam', 'thunderbolt'], { foe: 7 }), 'thunderbolt');
  assert.equal(autoPick(['zap-cannon', 'thunderbolt']), 'thunderbolt');
  assert.equal(autoPick(['tackle', 'seismic-toss'], { user: 25 }), 'seismic-toss');
  assert.equal(autoPick(['tackle', 'aerial-ace'], { user: 25 }), 'aerial-ace');
  assert.equal(autoPick(['ember', 'tackle']), 'tackle');
});

test('the automatic action keeps the first of two equal attacks', () => {
  assert.equal(autoPick(['tackle', 'pound']), 'tackle');
});

test('the automatic action lets chance decide between close attacks, and between attacks that cannot hurt', () => {
  assert.equal(autoPick(['vine-whip', 'tackle'], { user: 25, random: sequence(0, 0.9) }), 'tackle');
  assert.equal(autoPick(['tackle', 'pound'], { foe: 94, random: sequence(0.01, 0.05) }), 'pound');
});

test('the automatic action prefers a status move to an attack the rival resists', () => {
  assert.equal(autoPick(['tackle', 'growl'], { foe: 95, random: () => 0.9 }), 'growl');
});

test('an automatic replacement picks among the benched Pokémon by chance', () => {
  const battle = singles([mon(25, ['splash']), snorlax(), snorlax()], snorlax(['tackle']));
  lead(battle, 0).hp = 1;
  turn(battle, use(battle, 0, 'splash'), use(battle, 1, 'tackle'));
  assert.equal(battle.phase, 'replace');
  battle.random = () => 0.9;
  assert.deepEqual(autoAction(battle, 0), { type: 'switch', to: 2 });
  battle.random = () => 0;
  assert.deepEqual(autoAction(battle, 0), { type: 'switch', to: 1 });
});

test('moves that depend on what the rival does next are never judged doomed in advance', () => {
  const battle = singles(mon(25, ['sucker-punch', 'thunderclap', 'shell-trap', 'focus-punch']), mon(25, ['dream-eater']));
  const me = lead(battle, 0);
  const rival = lead(battle, 1);
  assert.deepEqual([0, 1, 2, 3].map((slot) => moveWillFail(battle, me, slot, rival)), [false, false, false, false]);
  assert.equal(moveWillFail(battle, me, STRUGGLE_MOVE, rival), false);
  assert.equal(moveWillFail(battle, rival, 0, me), true);
});
