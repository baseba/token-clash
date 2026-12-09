import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, submit } from '../battle.js';
import type { BattleFighter } from '../battle-types.js';
import { fighterAt } from '../engine/state.js';

const EVEN_HP = { hp: 4, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 };
let entryCount = 0;
const pokemon = (finalID: number, ability: string | null, moves: string[] = ['splash']): any => ({
  id: `gen6-7-${entryCount++}`,
  finalID,
  baseID: finalID,
  rarity: 'rare',
  level: 50,
  ivs: PERFECT_IVS,
  abilityChoice: ability,
  learned: moves,
  moveset: moves,
});

function battleOf(ours: any, theirs: any, random: () => number = () => 0.5): BattleState {
  return createBattle({ id: 'gen6-7', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
}

const activeOn = (battle: BattleState, side: number) => fighterAt(battle, { side, slot: 0 });

function grant(fighter: BattleFighter, ability: string): void {
  fighter.ability = ability;
  fighter.baseAbility = ability;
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

test('Refrigerate turns Normal attacks into stronger Ice attacks', () => {
  const hyperVoice = battleOf(pokemon(699, 'refrigerate', ['hyper-voice']), pokemon(94, 'cursed-body'));
  const hyperVoiceDamage = damageTo(play(hyperVoice, 'hyper-voice'), 1);
  const iceBeam = battleOf(pokemon(699, 'refrigerate', ['ice-beam']), pokemon(94, 'cursed-body'));
  const iceBeamDamage = damageTo(play(iceBeam, 'ice-beam'), 1);
  assert.ok(iceBeamDamage > 0);
  assert.ok(hyperVoiceDamage > iceBeamDamage, `${hyperVoiceDamage} > ${iceBeamDamage}`);
});

function flowerVeiled(moves: string[], foeMoves: string[]): BattleState {
  const battle = battleOf(pokemon(3, 'overgrow', moves), pokemon(143, 'thick-fat', foeMoves));
  grant(activeOn(battle, 0), 'flower-veil');
  return battle;
}

test('Flower Veil keeps a foe from giving a Grass type a major status, but not confusion', () => {
  const paralysis = flowerVeiled(['splash'], ['thunder-wave']);
  const events = play(paralysis, 'splash', 'thunder-wave');
  assert.equal(activeOn(paralysis, 0).status, null);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);

  const confusion = flowerVeiled(['splash'], ['confuse-ray']);
  play(confusion, 'splash', 'confuse-ray');
  assert.ok(activeOn(confusion, 0).volatiles.confusion);
});

test('Flower Veil lets a Grass type put itself to sleep and lower its own stats', () => {
  const resting = flowerVeiled(['rest'], ['splash']);
  activeOn(resting, 0).hp = 1;
  play(resting, 'rest');
  assert.equal(activeOn(resting, 0).status?.kind, 'slp');

  const storming = flowerVeiled(['leaf-storm'], ['splash']);
  play(storming, 'leaf-storm');
  assert.equal(activeOn(storming, 0).boosts.satk, -2);
});

test('Flower Veil blocks only the drops a foe causes on a Grass type, and says so', () => {
  const growled = flowerVeiled(['splash'], ['growl']);
  const events = play(growled, 'splash', 'growl');
  assert.equal(activeOn(growled, 0).boosts.atk, 0);
  assert.deepEqual(notesOn(events, 0), ['noDrop']);

  const swaggered = flowerVeiled(['splash'], ['swagger']);
  const raised = play(swaggered, 'splash', 'swagger');
  assert.equal(activeOn(swaggered, 0).boosts.atk, 2);
  assert.deepEqual(notesOn(raised, 0), []);
});

test('Flower Veil does nothing for a Pokémon that is not a Grass type', () => {
  const paralysis = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['thunder-wave']));
  grant(activeOn(paralysis, 0), 'flower-veil');
  play(paralysis, 'splash', 'thunder-wave');
  assert.equal(activeOn(paralysis, 0).status?.kind, 'par');

  const growled = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['growl']));
  grant(activeOn(growled, 0), 'flower-veil');
  play(growled, 'splash', 'growl');
  assert.equal(activeOn(growled, 0).boosts.atk, -1);
});

test('Stance Change says so when Aegislash goes back to its Shield form for a status move', () => {
  const battle = battleOf(pokemon(681, 'stance-change', ['shadow-sneak', 'swords-dance']), pokemon(143, 'thick-fat'));
  const aegislash = activeOn(battle, 0);
  assert.deepEqual(notesOn(play(battle, 'shadow-sneak'), 0), ['formBlade']);
  assert.equal(aegislash.form, 'aegislash-blade');
  assert.deepEqual(notesOn(play(battle, 'swords-dance'), 0), ['formShield']);
  assert.equal(aegislash.form, null);
});

test('Stance Change does nothing for a Pokémon other than Aegislash', () => {
  const battle = battleOf(pokemon(143, 'thick-fat', ['swords-dance']), pokemon(143, 'thick-fat'));
  grant(activeOn(battle, 0), 'stance-change');
  assert.deepEqual(notesOn(play(battle, 'swords-dance'), 0), []);
  assert.equal(activeOn(battle, 0).form, null);
});

test('Shields Down says so when Minior goes back to its Meteor form above half HP', () => {
  const battle = battleOf({ ...pokemon(774, 'shields-down'), evs: EVEN_HP }, pokemon(143, 'thick-fat'));
  const minior = activeOn(battle, 0);
  minior.hp = minior.stats.hp / 2;
  assert.ok(Number.isInteger(minior.hp));
  assert.deepEqual(notesOn(play(battle, 'splash'), 0), ['formCore']);
  minior.hp = minior.stats.hp;
  assert.deepEqual(notesOn(play(battle, 'splash'), 0), ['formMeteor']);
  assert.equal(minior.form, null);
});

test('Shields Down keeps Minior free of major status only in its Meteor form', () => {
  const meteor = battleOf(pokemon(774, 'shields-down'), pokemon(143, 'thick-fat', ['thunder-wave']));
  const shielded = play(meteor, 'splash', 'thunder-wave');
  assert.equal(activeOn(meteor, 0).status, null);
  assert.equal(eventsOn(shielded, 'ability', 0).length, 1);

  const confused = battleOf(pokemon(774, 'shields-down'), pokemon(143, 'thick-fat', ['confuse-ray']));
  play(confused, 'splash', 'confuse-ray');
  assert.ok(activeOn(confused, 0).volatiles.confusion);

  const core = battleOf({ ...pokemon(774, 'shields-down'), evs: EVEN_HP }, pokemon(143, 'thick-fat', ['splash', 'thunder-wave']));
  const minior = activeOn(core, 0);
  minior.hp = minior.stats.hp / 2;
  play(core, 'splash');
  assert.ok(minior.form);
  play(core, 'splash', 'thunder-wave');
  assert.equal(minior.status?.kind, 'par');

  const other = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['thunder-wave']));
  grant(activeOn(other, 0), 'shields-down');
  play(other, 'splash', 'thunder-wave');
  assert.equal(activeOn(other, 0).status?.kind, 'par');
});

test('Liquid Voice turns sound moves into Water moves', () => {
  const battle = battleOf(pokemon(730, 'liquid-voice', ['hyper-voice']), pokemon(76, 'sturdy'));
  const hits = eventsOn(play(battle, 'hyper-voice'), 'damage', 1);
  assert.deepEqual(hits.map((event) => event.eff), [4]);
});

test('Triage lets a healing move go before a faster foe\'s +2 priority attack', () => {
  const battle = battleOf(pokemon(764, 'triage', ['recover']), pokemon(291, 'speed-boost', ['extreme-speed']));
  activeOn(battle, 0).hp = Math.floor(activeOn(battle, 0).stats.hp / 2);
  assert.equal(firstMover(play(battle, 'recover', 'extreme-speed')), 0);
});

test('Surge Surfer doubles the Speed only on Electric Terrain', () => {
  const surging = battleOf(pokemon(26, 'static', ['tackle']), pokemon(785, 'electric-surge', ['tackle']));
  grant(activeOn(surging, 0), 'surge-surfer');
  assert.equal(surging.field.terrain, 'electric');
  assert.equal(firstMover(play(surging, 'tackle', 'tackle')), 0);

  const calm = battleOf(pokemon(26, 'static', ['tackle']), pokemon(135, 'volt-absorb', ['tackle']));
  grant(activeOn(calm, 0), 'surge-surfer');
  assert.equal(calm.field.terrain, null);
  assert.equal(firstMover(play(calm, 'tackle', 'tackle')), 1);
});

test('Battle Bond raises Attack, Sp. Atk and Speed after the first knockout only', () => {
  const battle = battleOf(pokemon(658, 'torrent', ['surf']), [pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')]);
  const greninja = activeOn(battle, 0);
  grant(greninja, 'battle-bond');
  activeOn(battle, 1).hp = 1;
  const events = play(battle, 'surf');
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
  assert.deepEqual([greninja.boosts.atk, greninja.boosts.satk, greninja.boosts.spd], [1, 1, 1]);
  submit(battle, 1, { type: 'switch', to: 1 });
  activeOn(battle, 1).hp = 1;
  play(battle, 'surf');
  assert.equal(activeOn(battle, 1).hp, 0);
  assert.deepEqual([greninja.boosts.atk, greninja.boosts.satk, greninja.boosts.spd], [1, 1, 1]);
});

function zygarde(): BattleState {
  const battle = battleOf([{ ...pokemon(718, 'aura-break'), evs: EVEN_HP }, pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat'));
  grant(activeOn(battle, 0), 'power-construct');
  return battle;
}

test('Power Construct completes Zygarde for good once it is at half HP or less', () => {
  const battle = zygarde();
  const zygardeFighter = activeOn(battle, 0);
  zygardeFighter.hp = zygardeFighter.stats.hp / 2;
  assert.ok(Number.isInteger(zygardeFighter.hp));
  assert.deepEqual(notesOn(play(battle, 'splash'), 0), ['formComplete']);
  assert.equal(zygardeFighter.form, 'zygarde-complete');
  zygardeFighter.hp = 1;
  assert.deepEqual(notesOn(play(battle, 'splash'), 0), []);
  play(battle, { type: 'switch', to: 1 });
  assert.equal(zygardeFighter.form, 'zygarde-complete');
  play(battle, { type: 'switch', to: 0 });
  assert.equal(zygardeFighter.form, 'zygarde-complete');
});

test('Power Construct leaves Zygarde above half HP, and any other species, as they are', () => {
  const healthy = zygarde();
  const zygardeFighter = activeOn(healthy, 0);
  zygardeFighter.hp = zygardeFighter.stats.hp / 2 + 1;
  assert.deepEqual(notesOn(play(healthy, 'splash'), 0), []);
  assert.equal(zygardeFighter.form, null);

  const other = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat'));
  grant(activeOn(other, 0), 'power-construct');
  activeOn(other, 0).hp = 1;
  assert.deepEqual(notesOn(play(other, 'splash'), 0), []);
});

test('Comatose keeps Komala free of major status, but not of confusion', () => {
  const paralysis = battleOf(pokemon(775, 'comatose'), pokemon(143, 'thick-fat', ['thunder-wave']));
  const shielded = play(paralysis, 'splash', 'thunder-wave');
  assert.equal(activeOn(paralysis, 0).status, null);
  assert.equal(eventsOn(shielded, 'ability', 0).length, 1);

  const confusion = battleOf(pokemon(775, 'comatose'), pokemon(143, 'thick-fat', ['confuse-ray']));
  play(confusion, 'splash', 'confuse-ray');
  assert.ok(activeOn(confusion, 0).volatiles.confusion);
});

test('Tangling Hair lowers the Speed of a foe that makes contact', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  grant(activeOn(battle, 0), 'tangling-hair');
  const events = play(battle, 'splash', 'tackle');
  assert.equal(activeOn(battle, 1).boosts.spd, -1);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Neuroforce makes only super effective hits stronger', () => {
  const damage = (ability: string, foe: number) => {
    const battle = battleOf(pokemon(143, 'thick-fat', ['brick-break']), pokemon(foe, 'no-guard'));
    grant(activeOn(battle, 0), ability);
    return damageTo(play(battle, 'brick-break'), 1);
  };
  assert.equal(damage('neuroforce', 68), damage('thick-fat', 68));
  assert.ok(damage('neuroforce', 143) > damage('thick-fat', 143));
});
