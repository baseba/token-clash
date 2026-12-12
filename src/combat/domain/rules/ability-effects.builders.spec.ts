import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleFighter, BattleMove, BattleState } from '../battle-types.js';
import { type Action, STRUGGLE_MOVE, createBattle, submit } from '../battle.js';
import { abilityInfo } from '../../../catalog/domain/abilities.js';
import { run } from '../engine/ability-engine.js';
import { fighterAt } from '../engine/state.js';

const SNORLAX = 143;
const GENGAR = 94;
const MINIOR = 774;
const KECLEON = 352;

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };

interface Pick {
  species?: number;
  moves?: string[];
  ability?: string | null;
  id?: string;
}

let entries = 0;
const entry = ({ species = SNORLAX, moves = ['splash'], id = `builders-${(entries += 1)}` }: Pick): any => ({
  id,
  finalID: species,
  baseID: species,
  rarity: 'rare',
  level: 50,
  ivs: IV,
  learned: moves,
  moveset: moves,
});

function battleOf(teams: Pick[][], random: () => number, slots: 1 | 2 = 1): BattleState {
  const battle = createBattle({
    id: 'builders',
    slots,
    random,
    sides: teams.map((picks, sideIndex) => ({ trainerId: `trainer-${sideIndex}`, name: `Trainer ${sideIndex}`, entries: picks.map(entry) })),
  });
  battle.sides.forEach((side, sideIndex) => side.team.forEach((fighter, index) => (fighter.ability = teams[sideIndex][index].ability ?? null)));
  return battle;
}

const duel = (mine: Pick[], theirs: Pick[], random: () => number = () => 0.5): BattleState => battleOf([mine, theirs], random);

const lead = (battle: BattleState, sideIndex: number): BattleFighter => fighterAt(battle, { side: sideIndex, slot: 0 });

function action(battle: BattleState, sideIndex: number, choice: string | number): Action {
  if (typeof choice === 'number') return { type: 'switch', to: choice };
  const index = lead(battle, sideIndex).moves.findIndex((move) => move.key === choice);
  assert.notEqual(index, -1, choice);
  return { type: 'move', move: index };
}

function playTurn(battle: BattleState, mine: string | number, theirs: string | number): BattleEvent[] {
  const first = action(battle, 0, mine);
  const second = action(battle, 1, theirs);
  submit(battle, 0, first);
  return submit(battle, 1, second) ?? [];
}

const shown = (events: BattleEvent[], sideIndex: number, key: string): boolean =>
  events.some((event) => event.type === 'ability' && event.side === sideIndex && event.ability === abilityInfo(key)?.name);
const damageTo = (events: BattleEvent[], sideIndex: number): number =>
  events.reduce((sum, event) => (event.type === 'damage' && event.side === sideIndex ? sum + event.amount : sum), 0);

const moveOf = (fighter: BattleFighter, key: string): BattleMove => {
  const slot = fighter.moves.findIndex((known) => known.key === key);
  assert.notEqual(slot, -1, key);
  const move = fighter.moves[slot];
  return { ...move, effectivePriority: move.priority, slot, lock: { move: slot } };
};

function hitWith(move: string, attacker: Pick, target: Pick = {}, prepare: (battle: BattleState) => void = () => {}): number {
  const battle = duel([{ ...attacker, moves: [move] }], [{ ...target, moves: ['splash'] }]);
  prepare(battle);
  return damageTo(playTurn(battle, move, 'splash'), 1);
}

const answerHit = (battle: BattleState, target: BattleFighter, attacker: BattleFighter, before: number): void => {
  battle.events = [];
  run(battle, target, 'onDamagingHit', moveOf(attacker, 'tackle'), attacker, { crit: false, before, dmg: before - target.hp });
};

test('Weak Armor answers physical hits only', () => {
  for (const [move, answers] of [['tackle', true], ['water-gun', false]] as const) {
    const battle = duel([{ moves: [move] }], [{ ability: 'weak-armor' }]);
    playTurn(battle, move, 'splash');
    assert.equal(lead(battle, 1).boosts.spd, answers ? 2 : 0, move);
    assert.equal(lead(battle, 1).boosts.def, answers ? -1 : 0, move);
  }
});

test('Ice Scales halves special damage and leaves physical damage alone', () => {
  assert.equal(hitWith('tackle', {}, { ability: 'ice-scales' }), hitWith('tackle', {}));
  assert.ok(hitWith('water-gun', {}, { ability: 'ice-scales' }) < hitWith('water-gun', {}));
});

test('Static ignores the contact of a Long Reach attacker', () => {
  for (const [reach, paralyzed] of [[null, true], ['long-reach', false]] as const) {
    const battle = duel([{ moves: ['tackle'], ability: reach }], [{ ability: 'static' }], () => 0.1);
    playTurn(battle, 'tackle', 'splash');
    assert.equal(lead(battle, 0).status?.kind === 'par', paralyzed, String(reach));
  }
});

test('Static paralyzes on a roll below three tenths and not on a roll of exactly three tenths', () => {
  for (const [roll, paralyzed] of [[0.29, true], [0.3, false]] as const) {
    const battle = duel([{ moves: ['tackle'] }], [{ ability: 'static' }], () => roll);
    playTurn(battle, 'tackle', 'splash');
    assert.equal(lead(battle, 0).status?.kind === 'par', paralyzed, String(roll));
  }
});

test('Static shows itself when it paralyzes the attacker', () => {
  const battle = duel([{ moves: ['tackle'] }], [{ ability: 'static' }], () => 0.1);
  const events = playTurn(battle, 'tackle', 'splash');
  assert.equal(lead(battle, 0).status?.kind, 'par');
  assert.ok(shown(events, 1, 'static'));
});

test('Berserk answers a hit that takes its holder from above half to half or less', () => {
  const cases = [
    { before: 200, after: 100, answers: true },
    { before: 200, after: 101, answers: false },
    { before: 100, after: 60, answers: false },
    { before: 90, after: 50, answers: false },
  ];
  for (const { before, after, answers } of cases) {
    const battle = duel([{ moves: ['tackle'] }], [{ ability: 'berserk' }]);
    const holder = lead(battle, 1);
    holder.stats.hp = 200;
    holder.hp = after;
    answerHit(battle, holder, lead(battle, 0), before);
    assert.equal(holder.boosts.satk, answers ? 1 : 0, `${before} to ${after}`);
  }
});

test('Anger Shell stays quiet when the hit knocks its holder out', () => {
  const battle = duel([{ moves: ['tackle'] }], [{ ability: 'anger-shell' }]);
  const holder = lead(battle, 1);
  holder.stats.hp = 200;
  holder.hp = 0;
  answerHit(battle, holder, lead(battle, 0), 200);
  assert.ok(!shown(battle.events, 1, 'anger-shell'));
});

test('Beast Boost raises the first of two tied highest stats', () => {
  const battle = duel([{ moves: ['tackle'], ability: 'beast-boost' }], [{}, {}]);
  const booster = lead(battle, 0);
  booster.stats = { ...booster.stats, atk: 150, def: 150, satk: 50, sdef: 50, spd: 50 };
  lead(battle, 1).hp = 1;
  playTurn(battle, 'tackle', 'splash');
  assert.equal(booster.boosts.atk, 1);
  assert.equal(booster.boosts.def, 0);
});

test('Steelworker powers up Steel moves by half and leaves other types alone', () => {
  const boosted = hitWith('iron-head', { ability: 'steelworker' });
  assert.ok(Math.abs(boosted / hitWith('iron-head', {}) - 1.5) < 0.05, `${boosted}`);
  assert.equal(hitWith('tackle', { ability: 'steelworker' }), hitWith('tackle', {}));
});

test('Iron Fist powers up punching moves by a fifth and leaves other moves alone', () => {
  const boosted = hitWith('mega-punch', { ability: 'iron-fist' });
  assert.ok(Math.abs(boosted / hitWith('mega-punch', {}) - 1.2) < 0.05, `${boosted}`);
  assert.equal(hitWith('tackle', { ability: 'iron-fist' }), hitWith('tackle', {}));
});

test('Blaze powers up Fire moves from exactly a third of the max HP down', () => {
  const atHealth = (hp: number) =>
    hitWith('ember', { ability: 'blaze' }, {}, (battle) => {
      lead(battle, 0).stats.hp = 150;
      lead(battle, 0).hp = hp;
    });
  assert.ok(atHealth(50) > atHealth(51));
});

test('Swift Swim doubles the Speed in rain', () => {
  for (const [weather, firstSide] of [[null, 1], ['rain', 0]] as const) {
    const battle = duel([{ moves: ['tackle'], ability: 'swift-swim' }], [{ moves: ['tackle'] }]);
    battle.field.weather = weather;
    battle.field.weatherTurns = weather ? 5 : 0;
    lead(battle, 0).stats.spd = 60;
    lead(battle, 1).stats.spd = 100;
    const movers = playTurn(battle, 'tackle', 'tackle').filter((event) => event.type === 'move');
    assert.equal(movers[0]?.side, firstSide, String(weather));
  }
});

test('Pixilate turns Normal moves into Fairy moves a fifth stronger', () => {
  const psychic = (battle: BattleState): void => {
    lead(battle, 0).types = ['psychic'];
  };
  const plain = hitWith('strength', {}, {}, psychic);
  const pixilated = hitWith('strength', { ability: 'pixilate' }, {}, psychic);
  assert.ok(Math.abs(pixilated / plain - 1.2) < 0.05, `${pixilated} against ${plain}`);
  assert.ok(hitWith('strength', { ability: 'pixilate' }, { species: GENGAR }) > 0, 'a Fairy move touches a Ghost');
});

test('Pixilate leaves a move that picks its own type alone', () => {
  assert.equal(hitWith('weather-ball', { ability: 'pixilate' }, { species: GENGAR }), 0);
  assert.equal(hitWith('weather-ball', { ability: 'pixilate' }), hitWith('weather-ball', {}));
});

test('Limber blocks the paralysis a foe causes and says so', () => {
  const battle = duel([{ moves: ['thunder-wave'] }], [{ ability: 'limber' }]);
  const events = playTurn(battle, 'thunder-wave', 'splash');
  assert.equal(lead(battle, 1).status, null);
  assert.ok(shown(events, 1, 'limber'));
});

test('a Mold Breaker hit paralyzes through Limber until Limber cures it at the end of the turn', () => {
  for (const [ability, paralyzed] of [[null, false], ['mold-breaker', true]] as const) {
    const battle = duel([{ moves: ['nuzzle'], ability }], [{ ability: 'limber' }]);
    const events = playTurn(battle, 'nuzzle', 'splash');
    assert.equal(events.some((event) => event.type === 'status' && event.side === 1 && event.status === 'par'), paralyzed, String(ability));
    assert.equal(events.some((event) => event.type === 'cure' && event.side === 1), paralyzed, String(ability));
  }
});

test('a status ability blocks without a word what no foe caused', () => {
  const battle = duel([{}], [{ ability: 'limber' }]);
  const holder = lead(battle, 1);
  for (const source of [null, holder]) {
    battle.events = [];
    assert.equal(run(battle, holder, 'onSetStatus', 'par', source), false);
    assert.ok(!shown(battle.events, 1, 'limber'));
  }
});

test('Immunity keeps Toxic Spikes from poisoning its holder without a word', () => {
  const battle = duel([{}, { ability: 'immunity' }], [{}]);
  battle.sides[0].toxicSpikes = 1;
  const events = playTurn(battle, 1, 'splash');
  assert.equal(battle.sides[0].team[1].status, null);
  assert.ok(!shown(events, 0, 'immunity'));
});

test('Volt Absorb says so and turns an Electric move into a quarter of its max HP', () => {
  const battle = duel([{ moves: ['thunderbolt'] }], [{ ability: 'volt-absorb' }]);
  const holder = lead(battle, 1);
  holder.hp = 1;
  const events = playTurn(battle, 'thunderbolt', 'splash');
  assert.ok(shown(events, 1, 'volt-absorb'));
  assert.deepEqual(events.flatMap((event) => (event.type === 'heal' && event.side === 1 ? [event.amount] : [])), [Math.floor(holder.stats.hp / 4)]);
  assert.ok(!events.some((event) => event.type === 'immune'));
  assert.ok(!holder.volatiles.flashFire, 'only Flash Fire keeps a flame');
});

test('Water Absorb turns a Water move into a quarter of its max HP', () => {
  const battle = duel([{ moves: ['water-gun'] }], [{ ability: 'water-absorb' }]);
  const holder = lead(battle, 1);
  holder.hp = 1;
  playTurn(battle, 'water-gun', 'splash');
  assert.equal(holder.hp, 1 + Math.floor(holder.stats.hp / 4));
});

test('Volt Absorb at full HP shows the move did nothing', () => {
  const battle = duel([{ moves: ['thunderbolt'] }], [{ ability: 'volt-absorb' }]);
  const events = playTurn(battle, 'thunderbolt', 'splash');
  assert.ok(events.some((event) => event.type === 'immune' && event.side === 1));
  assert.equal(damageTo(events, 1), 0);
});

test('a Mold Breaker Electric move hurts a Volt Absorb foe', () => {
  assert.ok(hitWith('thunderbolt', { ability: 'mold-breaker' }, { ability: 'volt-absorb' }) > 0);
});

test('Rough Skin stays quiet against an attacker that has already fainted', () => {
  const battle = duel([{ moves: ['tackle'] }], [{ ability: 'rough-skin' }]);
  const attacker = lead(battle, 0);
  attacker.hp = 0;
  answerHit(battle, lead(battle, 1), attacker, lead(battle, 1).hp);
  assert.deepEqual(battle.events, []);
});

test('Gooey stays quiet against an attacker that has already fainted', () => {
  const battle = duel([{ moves: ['tackle'] }], [{ ability: 'gooey' }], () => 0);
  const attacker = lead(battle, 0);
  attacker.hp = 0;
  answerHit(battle, lead(battle, 1), attacker, lead(battle, 1).hp);
  assert.deepEqual(battle.events, []);
});

test('Keen Eye keeps the accuracy from dropping and nothing else', () => {
  for (const [move, stat] of [['sand-attack', 'acc'], ['growl', 'atk']] as const) {
    const battle = duel([{ moves: [move] }], [{ ability: 'keen-eye' }]);
    playTurn(battle, move, 'splash');
    assert.equal(lead(battle, 1).boosts[stat], stat === 'acc' ? 0 : -1, move);
  }
});

test('Own Tempo says nothing against an Intimidate that Mist already stopped', () => {
  const battle = duel([{}, { ability: 'intimidate' }], [{ ability: 'own-tempo' }]);
  battle.sides[1].conds.mist = 5;
  const events = playTurn(battle, 1, 'splash');
  assert.ok(shown(events, 0, 'intimidate'));
  assert.ok(!shown(events, 1, 'own-tempo'));
  assert.equal(lead(battle, 1).boosts.atk, 0);
});

const MINIOR_CORES = ['minior-red', 'minior-orange', 'minior-yellow', 'minior-green', 'minior-blue', 'minior-indigo', 'minior-violet'];

const miniorDuel = (id = 'minior', foe: Pick = {}): BattleState => duel([{ species: MINIOR, ability: 'shields-down', id }], [foe]);

const toHalf = (fighter: BattleFighter): void => {
  fighter.hp = Math.floor(fighter.stats.hp / 2);
};

test('Minior drops its shell at half HP and shows a core of one of seven colors', () => {
  const cores = new Set<string | null>();
  for (let index = 0; index < 40; index += 1) {
    const id = `minior-${index}`;
    const battle = miniorDuel(id);
    toHalf(lead(battle, 0));
    playTurn(battle, 'splash', 'splash');
    cores.add(lead(battle, 0).form);
  }
  assert.deepEqual([...cores].sort(), [...MINIOR_CORES].sort());
});

test('Minior shows its core as soon as it comes in at half HP', () => {
  const battle = duel([{ moves: ['splash'] }, { species: MINIOR, ability: 'shields-down' }], [{ moves: ['tackle'] }]);
  lead(battle, 0).hp = 1;
  toHalf(battle.sides[0].team[1]);
  playTurn(battle, 'splash', 'tackle');
  submit(battle, 0, { type: 'switch', to: 1 });
  assert.ok(MINIOR_CORES.includes(lead(battle, 0).form ?? ''));
});

test('Gastro Acid cannot stop Shields Down', () => {
  const battle = miniorDuel('minior', { moves: ['gastro-acid'] });
  toHalf(lead(battle, 0));
  playTurn(battle, 'splash', 'gastro-acid');
  assert.ok(!lead(battle, 0).volatiles.gastroAcid);
  assert.ok(MINIOR_CORES.includes(lead(battle, 0).form ?? ''));
});

test('Trace cannot copy Shields Down', () => {
  const battle = duel([{ species: MINIOR, ability: 'shields-down' }], [{}, { ability: 'trace' }]);
  playTurn(battle, 'splash', 1);
  assert.equal(lead(battle, 1).ability, 'trace');
});

test('Stench makes the foe flinch on a roll below a tenth', () => {
  const battle = duel([{ moves: ['tackle'], ability: 'stench' }], [{ moves: ['tackle'] }], () => 0.05);
  lead(battle, 0).stats.spd = 200;
  const events = playTurn(battle, 'tackle', 'tackle');
  assert.ok(events.some((event) => event.type === 'cant' && event.side === 1 && event.reason === 'flinch'));
});

test('Stench only adds a flinch to moves that have none of their own, on a roll below a tenth', () => {
  const cases = [
    { move: 'tackle', roll: 0.05, flinches: true },
    { move: 'tackle', roll: 0.1, flinches: false },
    { move: 'tackle', roll: 0.5, flinches: false },
    { move: 'bite', roll: 0.05, flinches: false },
    { move: 'fire-fang', roll: 0.05, flinches: false },
  ];
  for (const { move, roll, flinches } of cases) {
    const battle = duel([{ moves: ['tackle', 'bite', 'fire-fang'], ability: 'stench' }], [{}]);
    battle.random = () => roll;
    const target = lead(battle, 1);
    run(battle, lead(battle, 0), 'onAfterMoveHit', moveOf(lead(battle, 0), move), target, 10);
    assert.equal(!!target.volatiles.flinch, flinches, `${move} at ${roll}`);
  }
});

test('Speed Boost waits until its holder has spent a whole turn on the field', () => {
  const battle = duel([{ ability: 'speed-boost' }, { ability: 'speed-boost' }], [{}]);
  playTurn(battle, 'splash', 'splash');
  assert.equal(lead(battle, 0).boosts.spd, 1);
  playTurn(battle, 1, 'splash');
  assert.equal(lead(battle, 0).boosts.spd, 0);
});

test('Battle Armor stops critical hits unless the attacker has Mold Breaker', () => {
  const critical = (attacker: string | null, target: string | null): boolean => {
    const battle = duel([{ moves: ['tackle'], ability: attacker }], [{ ability: target }], () => 0);
    return playTurn(battle, 'tackle', 'splash').some((event) => event.type === 'damage' && event.side === 1 && event.crit);
  };
  assert.ok(critical(null, null));
  assert.ok(!critical(null, 'battle-armor'));
  assert.ok(critical('mold-breaker', 'battle-armor'));
});

test('Sturdy gives way to a Mold Breaker attacker', () => {
  const battle = duel([{ moves: ['tackle'], ability: 'mold-breaker' }], [{ ability: 'sturdy' }, {}]);
  const target = lead(battle, 1);
  target.stats.hp = 5;
  target.hp = 5;
  playTurn(battle, 'tackle', 'splash');
  assert.equal(target.hp, 0);
});

test('Sturdy cannot save a fighter whose whole HP is one', () => {
  const battle = duel([{ moves: ['tackle'] }], [{ ability: 'sturdy' }, {}]);
  const target = lead(battle, 1);
  target.stats.hp = 1;
  target.hp = 1;
  playTurn(battle, 'tackle', 'splash');
  assert.equal(target.hp, 0);
});

test('Sturdy holds on against a hit that would take exactly all of its HP', () => {
  const battle = duel([{ moves: ['tackle'] }], [{ ability: 'sturdy' }]);
  const target = lead(battle, 1);
  battle.events = [];
  assert.equal(run(battle, target, 'onDamage', moveOf(lead(battle, 0), 'tackle'), lead(battle, 0), target.hp), target.hp - 1);
  assert.ok(shown(battle.events, 1, 'sturdy'));
});

test('Damp keeps Aftermath quiet unless a Mold Breaker attacker hit the Damp fighter too', () => {
  for (const [attacker, hurt] of [[null, false], ['mold-breaker', true]] as const) {
    const battle = battleOf(
      [
        [{ moves: ['brutal-swing'], ability: attacker }, {}, {}],
        [{ ability: 'damp' }, { ability: 'aftermath' }, {}, {}],
      ],
      () => 0.5,
      2,
    );
    const swinger = fighterAt(battle, { side: 0, slot: 0 });
    fighterAt(battle, { side: 1, slot: 1 }).hp = 1;
    submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
    const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
    assert.equal(events.some((event) => event.type === 'hurt' && event.side === 0 && event.slot === 0 && event.cause === 'ability'), hurt, String(attacker));
    assert.equal(swinger.hp < swinger.stats.hp, hurt, String(attacker));
  }
});

test('Sand Veil shelters its holder from the sandstorm', () => {
  const battle = duel([{ ability: 'sand-veil' }], [{}]);
  battle.field.weather = 'sand';
  battle.field.weatherTurns = 5;
  const events = playTurn(battle, 'splash', 'splash');
  assert.ok(!events.some((event) => event.type === 'hurt' && event.side === 0));
  assert.ok(events.some((event) => event.type === 'hurt' && event.side === 1 && event.cause === 'sand'));
});

test('Sand Veil makes a fully accurate move miss on a high roll in a sandstorm, unless the attacker has Mold Breaker', () => {
  const lands = (target: string | null, attacker: string | null): boolean => {
    const battle = duel([{ moves: ['tackle'], ability: attacker }], [{ ability: target }], () => 0.85);
    battle.field.weather = 'sand';
    battle.field.weatherTurns = 5;
    return damageTo(playTurn(battle, 'tackle', 'splash'), 1) > 0;
  };
  assert.ok(lands(null, null));
  assert.ok(!lands('sand-veil', null));
  assert.ok(lands('sand-veil', 'mold-breaker'));
});

test('Oblivious keeps its holder from falling in love', () => {
  for (const [ability, smitten] of [[null, true], ['oblivious', false]] as const) {
    const battle = duel([{ moves: ['attract'] }], [{ ability }]);
    lead(battle, 0).gender = 'male';
    lead(battle, 1).gender = 'female';
    const events = playTurn(battle, 'attract', 'splash');
    assert.equal(!!lead(battle, 1).volatiles.attract, smitten, String(ability));
    assert.equal(shown(events, 1, 'oblivious'), !smitten, String(ability));
  }
});

test('Cloud Nine announces on entry that the weather stops working', () => {
  const battle = duel([{}, { ability: 'cloud-nine' }], [{}]);
  const events = playTurn(battle, 1, 'splash');
  assert.ok(events.some((event) => event.type === 'ability' && event.side === 0 && event.note === 'weatherOff'));
});

test('Compound Eyes raises the accuracy by three tenths', () => {
  for (const [ability, lands] of [[null, false], ['compound-eyes', true]] as const) {
    const battle = duel([{ moves: ['mega-punch'], ability }], [{}], () => 0.9);
    assert.equal(damageTo(playTurn(battle, 'mega-punch', 'splash'), 1) > 0, lands, String(ability));
  }
});

test('Insomnia keeps its holder awake but not safe from paralysis', () => {
  for (const [move, status] of [['spore', null], ['thunder-wave', 'par']] as const) {
    const battle = duel([{ moves: [move] }], [{ ability: 'insomnia' }]);
    playTurn(battle, move, 'splash');
    assert.equal(lead(battle, 1).status?.kind ?? null, status, move);
  }
});

const colorChange = (prepare: (holder: BattleFighter) => void = () => {}) => {
  const battle = duel([{ moves: ['water-gun'] }], [{ species: KECLEON, ability: 'color-change' }, {}]);
  const holder = lead(battle, 1);
  prepare(holder);
  return { holder, events: playTurn(battle, 'water-gun', 'splash') };
};
const typesChanged = (events: BattleEvent[]): boolean => events.some((event) => event.type === 'types' && event.side === 1);

test('Color Change turns its holder into the type of the move that hit it', () => {
  const { holder, events } = colorChange();
  assert.deepEqual(holder.types, ['water']);
  assert.ok(shown(events, 1, 'color-change'));
});

test('Color Change drops the second type when the hit matches the first', () => {
  const { holder } = colorChange((fighter) => {
    fighter.types = ['water', 'ground'];
  });
  assert.deepEqual(holder.types, ['water']);
});

test('Color Change does nothing when the holder already has only that type', () => {
  const { holder, events } = colorChange((fighter) => {
    fighter.types = ['water'];
  });
  assert.deepEqual(holder.types, ['water']);
  assert.ok(!shown(events, 1, 'color-change'));
  assert.ok(!typesChanged(events));
});

test('Color Change does nothing when the hit knocks its holder out', () => {
  const { holder, events } = colorChange((fighter) => {
    fighter.hp = 1;
  });
  assert.deepEqual(holder.types, ['normal']);
  assert.ok(!shown(events, 1, 'color-change'));
});

test('Color Change ignores Struggle, which has no type', () => {
  const battle = duel([{ moves: ['tackle'] }], [{ species: KECLEON, ability: 'color-change' }]);
  lead(battle, 0).pp.tackle = 0;
  submit(battle, 0, { type: 'move', move: STRUGGLE_MOVE });
  const events = submit(battle, 1, action(battle, 1, 'splash')) ?? [];
  assert.ok(damageTo(events, 1) > 0);
  assert.deepEqual(lead(battle, 1).types, ['normal']);
  assert.ok(!shown(events, 1, 'color-change'));
});

test('Flash Fire powers up its own Fire moves by half once it has absorbed one', () => {
  const damage = (absorbFirst: boolean) => {
    const battle = duel([{ moves: ['ember', 'tackle', 'splash'], ability: 'flash-fire' }], [{ moves: ['ember', 'splash'] }]);
    const absorbing = playTurn(battle, 'splash', absorbFirst ? 'ember' : 'splash');
    assert.equal(damageTo(absorbing, 0), 0);
    assert.equal(shown(absorbing, 0, 'flash-fire'), absorbFirst);
    return { ember: damageTo(playTurn(battle, 'ember', 'splash'), 1), tackle: damageTo(playTurn(battle, 'tackle', 'splash'), 1) };
  };
  const plain = damage(false);
  const fired = damage(true);
  assert.ok(Math.abs(fired.ember / plain.ember - 1.5) < 0.2, `${fired.ember} against ${plain.ember}`);
  assert.equal(fired.tackle, plain.tackle);
});

test('Shield Dust blocks the extra effect of a hit', () => {
  for (const [ability, status] of [[null, 'par'], ['shield-dust', null]] as const) {
    const battle = duel([{ moves: ['thunderbolt'] }], [{ ability }], () => 0.05);
    playTurn(battle, 'thunderbolt', 'splash');
    assert.equal(lead(battle, 1).status?.kind ?? null, status, String(ability));
  }
});

test('Own Tempo keeps its holder from confusion but not from paralysis', () => {
  const confused = duel([{ moves: ['confuse-ray'] }], [{ ability: 'own-tempo' }]);
  playTurn(confused, 'confuse-ray', 'splash');
  assert.equal(lead(confused, 1).volatiles.confusion, undefined);
  const paralyzed = duel([{ moves: ['thunder-wave'] }], [{ ability: 'own-tempo' }]);
  playTurn(paralyzed, 'thunder-wave', 'splash');
  assert.equal(lead(paralyzed, 1).status?.kind, 'par');
});
