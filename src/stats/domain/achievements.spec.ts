import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buyBlocker, isUnlocked, lookBlocker, originalOf, recordOf, spriteProgress, UNLOCKS } from './achievements.js';
import { isShopTrainer, STARTER_SPRITES, TRAINER_SPRITES, VARIANT_KEYS } from '../../catalog/domain/trainer-sprites.js';
import { DOWNLOADED_SPRITES } from '../../../shared/trainer-sprites.js';
import { speciesIdByName } from '../../catalog/domain/creatures.js';

const IV = { hp: 15, atk: 15, def: 15, satk: 15, sdef: 15, spd: 15 };
const entry = (finalID: number, extra: any = {}): any => ({ id: `e${finalID}-${extra.shiny ? 's' : 'n'}`, finalID, baseID: finalID, rarity: 'common', shiny: false, level: 50, ivs: IV, ...extra });
const GROUND = [27, 50, 74, 95, 104, 111, 194, 207, 231, 246, 259, 290, 322, 328, 339];
const record = ({ roster = [], wins = 0, losses = 0, challenges = [], tournaments = [], rankedFirst = false, team = [], totalTokens = 0 }: any = {}) =>
  recordOf({ trainer: { id: 'me', roster, wins, losses, totalTokens }, team, challenges, tournaments, rankedFirst });
const IRIS_CROWN = { id: 't4', status: 'finished', size: 4, champion: 0, seats: [{ id: 'me' }] };
const NO_TEAMS = { winner: 0, sides: [{ team: [] }, { team: [] }] };
const duel = (n: number, winnerId: string, extra: any = {}): any => ({ id: `c${n}`, hostId: 'me', hostName: 'Yo', guestId: 'rival', guestName: 'Rival', hostTeam: [], guestTeam: [], lineup: { format: 'singles' }, status: 'finished', mode: 'team', createdAt: n, finishedAt: n, winnerId, final: NO_TEAMS, ...extra });
const waysOf = (key: string, progress = spriteProgress(record())) => progress.find((sprite) => sprite.key === key)!.ways.map((way) => way.map((goal) => (goal.hint === undefined ? [goal.text, goal.need] : [goal.text, goal.need, goal.hint])));

test('every trainer sprite is either earned with an achievement or sold, and every original is earned', () => {
  for (const key of TRAINER_SPRITES) assert.equal([UNLOCKS.has(key), isShopTrainer(key)].filter(Boolean).length, 1, key);
  for (const key of DOWNLOADED_SPRITES) assert.ok(UNLOCKS.has(key), key);
  const newcomer = record({ roster: [entry(25)] });
  for (const key of STARTER_SPRITES) assert.ok(isUnlocked(newcomer, key), `${key} comes with the first Pokémon`);
});

test('class trainers ask for what they are about, harder the rarer they are', () => {
  const water = [7, 54, 60, 72, 79].map((id) => entry(id));
  assert.ok(!isUnlocked(record({ roster: water.slice(0, 2) }), 'fisherman'));
  assert.ok(isUnlocked(record({ roster: water.slice(0, 3) }), 'fisherman'), 'a common one: 3 of its type');
  assert.ok(!isUnlocked(record({ roster: water.slice(0, 4) }), 'scuba_diver_m'));
  assert.ok(isUnlocked(record({ roster: water }), 'scuba_diver_m'), 'a rare one: 5 of its type');
  assert.ok(isUnlocked(record({ roster: [entry(110)] }), 'rocket_grunt_m'), 'a Weezing is enough for a Rocket grunt');
  assert.ok(!isUnlocked(record({ roster: [entry(109)] }), 'rocket_grunt_m'), 'only fully evolved ones count');
  const grunt = spriteProgress(record()).find((p) => p.key === 'rocket_grunt_m')!;
  assert.match(grunt.goals[0].hint!, /Weezing/);
  assert.doesNotMatch(grunt.goals[0].hint!, /Koffing/);
  assert.equal(grunt.rarity, 'common');
  assert.ok(isUnlocked(record({ roster: [entry(6)] }), 'player_m'), 'an evolved starter for the protagonist');
  assert.ok(!isUnlocked(record({ roster: [entry(6)] }), 'nate'), 'Nate wants Unova starters');
  assert.ok(isUnlocked(record({ roster: [entry(497), entry(500)] }), 'nate'));
});

test('a regional form counts as its own Pokémon for a goal by name, and does not make one more species or shiny', () => {
  const persians = record({ roster: [entry(53, { shiny: true }), entry(speciesIdByName('Persian de Alola') as number, { shiny: true })] });
  assert.deepEqual([persians.species, persians.shinySpecies, persians.shinies], [[53], [53], 1]);
});

test('a legendary in another form still counts as a legendary of its region, once per species', () => {
  const deoxys = [entry(386, { rarity: 'legendary' }), entry(speciesIdByName('Deoxys Ataque') as number, { rarity: 'legendary' })];
  assert.deepEqual([record({ roster: deoxys }).legendaries, record({ roster: deoxys }).hoennLegendaries], [1, 1]);
  assert.equal(record({ roster: deoxys.slice(1) }).hoennLegendaries, 1);
});

test('a trainer that needs two of its three named Pokémon says how many', () => {
  const youngCouple = (...ids: number[]) => spriteProgress(record({ roster: ids.map((id) => entry(id)) })).find((sprite) => sprite.key === 'young_couple')!;
  const withLuvdisc = youngCouple(370);
  assert.deepEqual([withLuvdisc.goals[0].text, withLuvdisc.unlocked], ['Tener 2 de Luvdisc, Volbeat o Illumise en tu colección', false], 'a Luvdisc alone is not enough');
  assert.ok(youngCouple(370, 314).unlocked, 'Luvdisc and Illumise are two of the three');
});

test('a leader with a signature Pokémon can also be unlocked with it and half their type', () => {
  const brock = UNLOCKS.get('brock')!;
  assert.equal(brock.ways.length, 2);
  assert.ok(isUnlocked(record({ roster: [entry(208), entry(76), entry(141)] }), 'brock'), 'Steelix (Onix fully evolved) and half the rock types');
  assert.ok(!isUnlocked(record({ roster: [entry(95), entry(76)] }), 'brock'), 'an Onix is not fully evolved, and 2 rock types are not 3');
  assert.equal(UNLOCKS.get('viola')!.ways.length, 2, 'Vivillon is in the game, so Viola has her second way too');
});

test('gym leaders of a type unlock with 3, 6, 10 and 15 species of it (the last with a shiny of the type)', () => {
  const ground = (n: number, shiny = false) => record({ roster: GROUND.slice(0, n).map((id, i) => entry(id, { shiny: shiny && i === 0 })) });
  assert.ok(!isUnlocked(ground(2), 'giovanni'));
  assert.ok(isUnlocked(ground(3), 'giovanni'));
  assert.ok(!isUnlocked(ground(5), 'clay'));
  assert.ok(isUnlocked(ground(6), 'clay'));
  const roster = record({ roster: [74, 75, 76, 95, 111, 112, 138, 140, 142, 185, 246, 299, 304, 337, 338].map((id) => entry(id)) });
  assert.ok(isUnlocked(roster, 'roark'));
  assert.ok(!isUnlocked(roster, 'gordie'), 'the last one also needs a shiny');
  assert.ok(isUnlocked(record({ roster: [74, 75, 76, 95, 111, 112, 138, 140, 142, 185, 246, 299, 304, 337, 338].map((id, i) => entry(id, { shiny: i === 0 })) }), 'gordie'));
});

test('a species counts once, however many copies the collection has', () => {
  const copies = record({ roster: [entry(27), entry(27, { shiny: true }), entry(50)] });
  assert.equal(copies.speciesByType.ground, 2);
  assert.ok(!isUnlocked(copies, 'giovanni'));
});

test('the Elite Four need their type and wins against people', () => {
  const roster = GROUND.slice(0, 12).map((id) => entry(id));
  assert.ok(!isUnlocked(record({ roster, wins: 9 }), 'bertha'));
  assert.ok(isUnlocked(record({ roster, wins: 10 }), 'bertha'));
});

test('champions come from the Pokédex, tournaments and the ranking; Red has two ways', () => {
  const regional = (from: number, count: number) => record({ roster: Array.from({ length: count }, (_, i) => entry(from + i)) });
  for (const [key, from, need] of [['blue', 1, 45], ['lance', 152, 30], ['steven', 252, 40], ['cynthia', 387, 30], ['alder', 494, 45]] as const) {
    assert.ok(!isUnlocked(regional(from, need - 1), key), `${key} needs ${need}`);
    assert.ok(isUnlocked(regional(from, need), key), `${key} with ${need}`);
  }
  const crown = (size: number): any => ({ id: `t${size}`, status: 'finished', size, champion: 0, seats: [{ id: 'me' }] });
  assert.ok(isUnlocked(record({ tournaments: [crown(4)] }), 'iris'));
  assert.ok(!isUnlocked(record({ tournaments: [crown(4)] }), 'kieran'));
  assert.ok(isUnlocked(record({ tournaments: [crown(16)] }), 'kieran'));
  assert.ok(!isUnlocked(record({ rankedFirst: true, wins: 14 }), 'red'));
  assert.ok(isUnlocked(record({ rankedFirst: true, wins: 15 }), 'red'));
  const red = spriteProgress(record()).find((p) => p.key === 'red')!;
  assert.deepEqual(red.ways[1].map((g) => [g.text, g.need]), [['Especies registradas en la Pokédex', 250]]);
  assert.ok(isUnlocked(regional(1, 250), 'red'));
});

test('Leon needs 10 wins in a row against people; AI and tournament battles do not break or count', () => {
  const run = Array.from({ length: 10 }, (_, i) => duel(i, 'me'));
  assert.equal(record({ challenges: run }).bestStreak, 10);
  const broken = [...run.slice(0, 5), duel(4.5, 'rival'), ...run.slice(5)];
  assert.equal(record({ challenges: broken }).bestStreak, 5);
  const withAi = [...run.slice(0, 5), duel(4.5, 'rival', { ai: 'hard', guestId: 'ai:hard' }), ...run.slice(5)];
  assert.ok(isUnlocked(record({ challenges: withAi }), 'leon'));
});

test('a doubles or duo loss does not break the streak against people', () => {
  const run = Array.from({ length: 10 }, (_, i) => duel(i, 'me'));
  const duo = { format: 'duo', hostPartner: { id: 'ally', name: 'Ally', team: [] }, guestPartner: null };
  for (const lineup of [{ format: 'doubles' }, duo]) assert.equal(record({ challenges: [...run.slice(0, 5), duel(4.5, 'rival', { lineup }), ...run.slice(5)] }).bestStreak, 10);
});

test('villains unlock by beating the AI: a harder level also counts for the easier ones', () => {
  const beat = (ai: string, mode = 'team') => record({ challenges: [duel(1, 'me', { ai, mode, guestId: `ai:${ai}` })] });
  assert.ok(!isUnlocked(beat('mid'), 'archer'));
  assert.ok(isUnlocked(beat('hard'), 'archer'));
  assert.ok(!isUnlocked(beat('hard'), 'maxie'));
  assert.ok(isUnlocked(beat('skynet'), 'maxie'));
  assert.ok(isUnlocked(beat('skynet'), 'ghetsis'));
  assert.ok(isUnlocked(beat('easy', 'random'), 'cheryl'));
  assert.ok(!isUnlocked(beat('easy', 'random'), 'giacomo'));
  assert.ok(!isUnlocked(beat('easy'), 'cheryl'));
});

test('specials: shinies, tokens, a team without repeated types, flawless and low-level wins', () => {
  assert.ok(isUnlocked(record({ roster: [entry(25, { shiny: true })] }), 'collector'));
  assert.ok(isUnlocked(record({ totalTokens: 1_000_000_000 }), 'rich_f'));
  assert.ok(isUnlocked(record({ totalTokens: 10_000_000_000 }), 'rose'));
  const team = [25, 4, 7, 1, 74, 92].map((id) => entry(id));
  assert.ok(!record({ team }).diverseTeam, 'Bulbasaur and Gastly share Poison');
  assert.ok(record({ team: [25, 4, 7, 152, 74, 92].map((id) => entry(id)) }).diverseTeam);
  const final = (hp: number[]) => ({ winner: 0, sides: [{ team: hp.map((h, i) => ({ uid: `u${i}`, hp: h })) }, { team: [] }] });
  assert.ok(isUnlocked(record({ challenges: [duel(1, 'me', { final: final([10, 20, 30]) })] }), 'emmet'));
  assert.ok(!isUnlocked(record({ challenges: [duel(1, 'me', { final: final([10, 0, 30]) })] }), 'emmet'));
  const lowTeam = [0, 1, 2].map((i) => ({ ...entry(25), id: `u${i}`, level: 20 }));
  assert.ok(isUnlocked(record({ challenges: [duel(1, 'me', { hostTeam: lowTeam, final: final([1, 1, 1]) })] }), 'marnie'));
});

test('a recolor on sale unlocks when it is bought, and asks to unlock the original first', () => {
  assert.ok(!isUnlocked(record(), 'leon_shadow'));
  const bought = recordOf({ trainer: { id: 'me', roster: [], wins: 0, losses: 0, owned: ['trainer:leon_shadow'] }, team: [], challenges: [], tournaments: [], rankedFirst: false });
  assert.ok(isUnlocked(bought, 'leon_shadow'));
  const shadow = spriteProgress(record()).find((p) => p.key === 'leon_shadow')!;
  assert.equal(shadow.group, 'shop');
  assert.equal(shadow.goals[0].text, 'Desbloquear a Leon');
});

const firstStepOf = (key: string) => spriteProgress(record()).find((sprite) => sprite.key === key)!.goals[0].text;

test('the step to unlock the original names a class trainer by its Spanish title', () => {
  assert.equal(firstStepOf('mysterious_sisters__magenta'), 'Desbloquear a Hermanas misteriosas', 'a recolor on sale');
  assert.equal(firstStepOf('mysterious_sisters_pecharunt'), 'Desbloquear a Hermanas misteriosas', 'a recolor that is earned');
  assert.equal(firstStepOf('mysterious_sisters_pecharunt_shiny'), 'Desbloquear a Hermanas misteriosas', 'a shiny recolor');
});

test('the step to unlock the original names a trainer without a class title in Spanish', () => {
  assert.equal(firstStepOf('lt_surge__indigo'), 'Desbloquear a Teniente Surge');
  assert.equal(firstStepOf('rocket_boss_giovanni_1__amber'), 'Desbloquear a Giovanni');
  assert.equal(firstStepOf('collector__forest'), 'Desbloquear a Coleccionista');
  assert.equal(firstStepOf('rich_m__violet'), 'Desbloquear a Millonario ♂');
  assert.equal(firstStepOf('rich_f__violet'), 'Desbloquear a Millonaria ♀');
});

test('a locked sprite shows the way closest to done', () => {
  const progress = spriteProgress(record({ roster: [entry(27)] })).find((p) => p.key === 'giovanni')!;
  assert.equal(progress.unlocked, false);
  assert.equal(progress.group, 'gym');
  assert.deepEqual(progress.goals.map((g) => [g.have, g.need]), [[1, 3]]);
});

test('a recolored trainer needs its original first, plus what its colors are about', () => {
  const champion = { rankedFirst: true, wins: 30 };
  assert.ok(!isUnlocked(record({ roster: [entry(9), entry(6)] }), 'red_blue'), 'Red is not unlocked yet');
  assert.ok(!isUnlocked(record({ roster: [entry(6)], ...champion }), 'red_blue'));
  assert.ok(isUnlocked(record({ roster: [entry(9)], ...champion }), 'red_blue'), 'Red Azul is Blastoise');
  assert.ok(!isUnlocked(record({ roster: [entry(9)], ...champion }), 'red_charizard'));
  assert.ok(isUnlocked(record({ roster: [entry(6)], ...champion }), 'red_charizard'), 'Red Charizard is Charizard');
  const beatVeryHard = [duel(1, 'me', { ai: 'veryhard', guestId: 'ai:veryhard' })];
  for (const [key, id] of [['maxie_aqua', 382], ['archie_magma', 383]] as const) {
    assert.ok(!isUnlocked(record({ roster: [entry(id)] }), key), key);
    assert.ok(isUnlocked(record({ roster: [entry(id)], challenges: beatVeryHard }), key), key);
  }
  const johto = Array.from({ length: 75 }, (_, i) => entry(152 + i));
  assert.ok(!isUnlocked(record({ roster: johto }), 'lance_emerald'));
  assert.ok(isUnlocked(record({ roster: [...johto, entry(384)] }), 'lance_emerald'));
  const lance = spriteProgress(record()).find((p) => p.key === 'lance_emerald')!;
  assert.equal(lance.group, 'champion');
  assert.deepEqual(lance.goals.map((g) => [g.text, g.need]), [['Desbloquear a Lance', 1], ['Tener a Rayquaza en tu colección', 1]]);
});

test('a shiny recolor asks for its original trainer and that Pokémon in shiny', () => {
  const champion = { rankedFirst: true, wins: 30 };
  assert.ok(!isUnlocked(record({ roster: [entry(6, { shiny: true })] }), 'red_charizard_shiny'), 'Red is not unlocked yet');
  assert.ok(!isUnlocked(record({ roster: [entry(6)], ...champion }), 'red_charizard_shiny'), 'a plain Charizard is not enough');
  assert.ok(isUnlocked(record({ roster: [entry(6, { shiny: true })], ...champion }), 'red_charizard_shiny'));
  const shiny = spriteProgress(record({ roster: [entry(6)], ...champion })).find((p) => p.key === 'red_charizard_shiny')!;
  assert.equal(shiny.group, 'champion');
  assert.equal(shiny.title, 'Campeón · variante shiny');
  assert.deepEqual(shiny.goals.map((g) => [g.text, g.have >= g.need]), [
    ['Desbloquear a Red', true],
    ['Tener a Charizard shiny en tu colección', false],
  ]);
});

test('each partner variant asks for its trainer\'s signature Pokémon on top of the trainer', () => {
  const kanto = Array.from({ length: 75 }, (_, i) => entry(i + 1));
  assert.ok(isUnlocked(record({ roster: kanto }), 'blue'));
  assert.ok(isUnlocked(record({ roster: kanto }), 'blue_red'), 'Charizard (#6) is in the first 75');
  const sinnoh = Array.from({ length: 100 }, (_, i) => entry(387 + i)).filter((e) => e.finalID !== 445);
  assert.ok(!isUnlocked(record({ roster: sinnoh }), 'cynthia_garchomp'));
  assert.ok(isUnlocked(record({ roster: [...sinnoh, entry(445), entry(486)] }), 'cynthia_garchomp'));
});

test('a shop variant of a locked trainer shows both steps: the original first, then buying it', () => {
  const variant = spriteProgress(record()).find((p) => p.key.startsWith('cynthia__') && p.group === 'shop')!;
  assert.deepEqual(variant.goals.map((g) => [g.have, g.need]), [[0, 1], [0, 1]]);
  assert.match(variant.goals[0].text, /Cynthia/);
});

test('an earned color variant asks for its original and Pokémon of the type its color stands for', () => {
  const progress = spriteProgress(record());
  const cynthia = progress.find((p) => p.key.startsWith('cynthia__') && p.group === 'variant')!;
  assert.deepEqual(cynthia.goals.map((g) => g.need), [1, 12], 'the champion first, then 12 of the type: a harder original asks for more');
  assert.equal(cynthia.goals[0].text, 'Desbloquear a Cynthia');
  const gym = progress.find((p) => p.key.startsWith('brock__') && p.group === 'variant');
  if (gym) assert.deepEqual(gym.goals.map((g) => g.need), [1, 8]);
  const common = progress.find((p) => p.key.startsWith('fisherman__') && p.group === 'variant');
  if (common) assert.deepEqual(common.goals.map((g) => g.need), [1, 5]);
});

test('a trainer with several ways to unlock lists all of them, not only the closest', () => {
  const cyrus = spriteProgress(record()).find((p) => p.key === 'cyrus')!;
  assert.ok(cyrus.ways.length >= 2);
  assert.ok(cyrus.ways.some((way) => JSON.stringify(way) === JSON.stringify(cyrus.goals)), 'the closest way is one of them');
});

test('the shop sells a color variant only once its original trainer is unlocked', () => {
  assert.equal(buyBlocker(record(), 'trainer:iris__sapphire'), 'Primero desbloquea al entrenador original.');
  assert.equal(buyBlocker(record({ tournaments: [IRIS_CROWN] }), 'trainer:iris__sapphire'), null);
  assert.equal(buyBlocker(record(), 'ball:gb'), null, 'an item with no original is never blocked here');
  assert.equal(buyBlocker(record(), 'ball:nope'), null, 'an unknown item is left for the purchase itself to reject as not found');
});

test('the shop names the original a color variant needs, in Spanish for a class trainer, and says if it is unlocked', () => {
  assert.deepEqual(originalOf(record(), 'mysterious_sisters'), { available: false, requiresName: 'Hermanas misteriosas' });
  assert.deepEqual(originalOf(record(), 'iris'), { available: false, requiresName: 'Iris' });
  assert.deepEqual(originalOf(record({ tournaments: [IRIS_CROWN] }), 'iris'), { available: true, requiresName: 'Iris' });
});

test('a look is blocked while locked, with a message that says how to get it', () => {
  const ground = record({ roster: GROUND.slice(0, 3).map((id) => entry(id)) });
  assert.equal(lookBlocker(record(), undefined, 'giovanni'), 'Todavía no desbloqueas a ese entrenador.');
  assert.equal(lookBlocker(record(), undefined, 'iris__sapphire'), 'Ese entrenador se compra en tu perfil.');
  assert.equal(lookBlocker(ground, undefined, 'giovanni'), null);
  assert.equal(lookBlocker(ground, null, 'youngster_m'), null, 'starters come with the first Pokémon');
});

test('the look a player already wears is never blocked, even if it is locked for them now', () => {
  assert.equal(lookBlocker(record(), 'giovanni', 'giovanni'), null);
  assert.equal(lookBlocker(record(), 'iris__sapphire', 'iris__sapphire'), null);
  assert.equal(lookBlocker(record(), 'iris__sapphire', 'giovanni'), 'Todavía no desbloqueas a ese entrenador.');
});

test('an original never asks for the same Pokémon one of its recolors is named after', () => {
  for (const [key, unlock] of UNLOCKS) {
    if (unlock.group === 'variant' || VARIANT_KEYS.has(key)) continue;
    const asked = new Set(unlock.ways.flat().map((rule) => rule(record()).text).filter((text) => text.startsWith('Tener a ')));
    for (const [other, recolor] of UNLOCKS) {
      if (other === key || !other.startsWith(`${key}_`)) continue;
      for (const text of recolor.ways.flat().map((rule) => rule(record()).text)) assert.ok(!asked.has(text), `${key} and ${other} both ask: ${text}`);
    }
  }
});

test('a mythical recolor also unlocks with about a third of its region in the Pokédex', () => {
  const rock = [74, 75, 76, 95, 111, 112, 138, 140, 142, 185, 246, 299, 304, 337, 338].map((id) => entry(id));
  const kalos = (count: number) => Array.from({ length: count }, (_, i) => entry(650 + i));
  assert.ok(!isUnlocked(record({ roster: rock }), 'grant_diancie'));
  assert.ok(isUnlocked(record({ roster: [...rock, entry(719)] }), 'grant_diancie'), 'owning Diancie');
  assert.ok(!isUnlocked(record({ roster: [...rock, ...kalos(21)] }), 'grant_diancie'));
  assert.ok(isUnlocked(record({ roster: [...rock, ...kalos(22)] }), 'grant_diancie'), '22 of the 72 Kalos species');
});

test('an Ultra Beast recolor also unlocks with three other Ultra Beasts, and a Ruinous one with two of the four', () => {
  const legends = [144, 145, 146].map((id) => entry(id, { rarity: 'legendary' }));
  assert.ok(isUnlocked(record({ roster: [...legends, entry(793)] }), 'lusamine_nihilego'));
  assert.ok(!isUnlocked(record({ roster: [...legends, entry(794), entry(795)] }), 'lusamine_nihilego'));
  assert.ok(isUnlocked(record({ roster: [...legends, entry(794), entry(795), entry(796)] }), 'lusamine_nihilego'), 'any three Ultra Beasts');
  const rock = [74, 75, 76, 95, 111, 112, 138, 140, 142, 185, 246, 299, 304, 337, 338].map((id) => entry(id));
  assert.ok(!isUnlocked(record({ roster: [...rock, entry(1002)] }), 'hiker_ting_lu'));
  assert.ok(isUnlocked(record({ roster: [...rock, entry(1002), entry(1004)] }), 'hiker_ting_lu'), 'two Treasures of Ruin');
  assert.ok(!isUnlocked(record({ roster: [...rock, entry(1003)] }), 'hiker_ting_lu_shiny'), 'the shiny one still asks for a shiny Ting-Lu');
});

test('a duo partner wins and loses with their captain', () => {
  const partnerMe = { format: 'duo', hostPartner: { id: 'me', name: 'Yo', team: [] }, guestPartner: null };
  const duoVsAi = (winnerId: string) => duel(1, winnerId, { hostId: 'ally', hostName: 'Ally', guestId: 'ai:hard', guestName: 'IA', ai: 'hard', lineup: partnerMe });
  assert.equal(record({ challenges: [duoVsAi('ally')] }).aiWinsAtLeast.hard, 1);
  assert.equal(record({ challenges: [duoVsAi('ai:hard')] }).aiWinsAtLeast.hard, 0);
});

test('a species the Pokédex does not know counts in the collection but for no type', () => {
  const unknown = record({ roster: [entry(4000), entry(4000, { shiny: true })] });
  assert.deepEqual(unknown.species, [4000]);
  assert.deepEqual(unknown.shinySpecies, [4000]);
  assert.deepEqual(unknown.speciesByType, {});
  assert.deepEqual(unknown.shinyByType, {});
});

test('each kind of goal tells the player what it counts and how many it needs', () => {
  const expected: Record<string, unknown[][][]> = {
    brock: [[['Pokémon tipo Roca en tu colección', 3]], [['Tener a Steelix en tu colección', 1], ['Pokémon tipo Roca en tu colección', 2]]],
    gordie: [[['Pokémon tipo Roca en tu colección', 15], ['Pokémon shiny tipo Roca', 1]], [['Tener a Coalossal en tu colección', 1], ['Pokémon tipo Roca en tu colección', 8]]],
    bugsy: [[['Pokémon tipo Bicho en tu colección', 3]], [['Tener a Scizor o Kleavor en tu colección', 1, 'Cuenta cualquiera: Scizor, Kleavor'], ['Pokémon tipo Bicho en tu colección', 2]]],
    bertha: [[['Pokémon tipo Tierra en tu colección', 12], ['Victorias contra otros jugadores', 10]], [['Tener a Hippowdon en tu colección', 1], ['Pokémon tipo Tierra en tu colección', 6]]],
    iris: [[['Torneos ganados', 1]], [['Tener a Druddigon en tu colección', 1], ['Victorias contra otros jugadores', 10]]],
    archer: [[['Ganarle a la IA en Difícil o más difícil', 1]], [['Tener a Houndoom en tu colección', 1], ['Ganarle a la IA en Normal o más difícil', 1]]],
    collector: [[['Pokémon shiny en tu colección', 1]]],
    rich_kid_m: [[['Tokens en PokeTokenBar (500 millones)', 500_000_000]]],
    ace_trainer_m: [[['Especies en tu colección', 40]]],
    rocket_grunt_m: [[['Tener Pokémon del Team Rocket en tu colección', 1, 'Cuentan: Arbok, Weezing, Crobat, Raticate']]],
    interviewers: [[['Tener a Chatot y Exploud en tu colección', 2, 'Cuentan: Chatot, Exploud']]],
    artist: [[['Tener a Smeargle en tu colección', 1]]],
    dancer: [[['Tener a Hitmontop o Ludicolo en tu colección', 1, 'Cuentan: Hitmontop, Ludicolo']]],
    young_couple: [[['Tener 2 de Luvdisc, Volbeat o Illumise en tu colección', 2, 'Cuentan: Luvdisc, Volbeat, Illumise']]],
    nate: [[['Iniciales de Teselia evolucionados en tu colección', 2, 'Cuentan: Serperior, Emboar, Samurott']]],
    ace_trainer_m__forest: [[['Desbloquear a Entrenador guay', 1], ['Pokémon tipo Planta en tu colección', 5]]],
    ace_trainer_f__forest: [[['Desbloquear a Entrenadora guay', 1], ['Pokémon tipo Planta en tu colección', 5]]],
  };
  const progress = spriteProgress(record());
  for (const [key, ways] of Object.entries(expected)) assert.deepEqual(waysOf(key, progress), ways, key);
  assert.deepEqual(waysOf('player_m', progress)[0][0].slice(0, 2), ['Iniciales evolucionados en tu colección', 1]);
});

test('champions and mythical recolors name the region of the Pokédex they count, in Spanish', () => {
  const progress = spriteProgress(record());
  const pokedexGoal = (key: string, way: number) => waysOf(key, progress)[way].at(-1);
  for (const [key, region, need] of [['blue', 'Kanto', 45], ['lance', 'Johto', 30], ['steven', 'Hoenn', 40], ['cynthia', 'Sinnoh', 30], ['alder', 'Teselia', 45]] as const) {
    assert.deepEqual(pokedexGoal(key, 0), [`Especies de ${region} registradas en la Pokédex`, need], key);
  }
  const mythicals = [
    ['olympia_hoopa', 'Kalos', 22],
    ['malva_volcanion', 'Kalos', 22],
    ['maid_magearna', 'Alola', 26],
    ['hex_maniac_marshadow', 'Alola', 26],
    ['ranger_m_zeraora', 'Alola', 26],
    ['collector_melmetal', 'Alola', 26],
    ['milo_zarude', 'Galar', 29],
    ['mysterious_sisters_pecharunt', 'Paldea', 36],
  ] as const;
  for (const [key, region, need] of mythicals) assert.deepEqual(pokedexGoal(key, 1), [`Especies de ${region} registradas en la Pokédex`, need], key);
});

test('the last species of a region counts for that region', () => {
  assert.equal(record({ roster: [entry(151)] }).dexByRegion.kanto, 1, 'Mew closes Kanto');
});

test('a gym leader\'s signature Pokémon counts in any of its final forms', () => {
  const bugs = (scizorOrKleavor: number) => record({ roster: [entry(scizorOrKleavor), entry(15)] });
  assert.ok(isUnlocked(bugs(212), 'bugsy'), 'Scizor and Beedrill');
  assert.ok(isUnlocked(bugs(900), 'bugsy'), 'Kleavor and Beedrill');
});

test('starter trainers count only evolved starters, the third one of each region included', () => {
  assert.ok(isUnlocked(record({ roster: [entry(9)] }), 'player_m'), 'Blastoise');
  assert.ok(!isUnlocked(record({ roster: [entry(6), entry(25)] }), 'player_m_2'), 'Pikachu is no starter');
  assert.ok(isUnlocked(record({ roster: [entry(6), entry(9)] }), 'player_m_2'));
});

test('a copy that is shiny or legendary makes its species count as shiny or legendary', () => {
  const copies = record({ roster: [entry(27), entry(27, { shiny: true }), entry(150, { rarity: 'legendary' }), entry(150, { id: 'mewtwo-2' })] });
  assert.equal(copies.shinyByType.ground, 1);
  assert.equal(copies.legendaries, 1);
  assert.equal(record({ roster: [entry(25)] }).legendaries, 0);
});

test('Wallace wants a legendary from Hoenn', () => {
  assert.ok(!isUnlocked(record({ roster: [entry(150, { rarity: 'legendary' })] }), 'wallace'), 'Mewtwo is from Kanto');
  assert.ok(isUnlocked(record({ roster: [entry(382, { rarity: 'legendary' })] }), 'wallace'), 'Kyogre');
});

test('games against people add wins and losses', () => {
  assert.ok(!isUnlocked(record({ wins: 30, losses: 19 }), 'hau'));
  assert.ok(isUnlocked(record({ wins: 30, losses: 20 }), 'hau'));
});

test('a diverse team needs six Pokémon', () => {
  assert.ok(!record({ team: [25, 4, 7, 152, 74].map((id) => entry(id)) }).diverseTeam);
});

test('the streak follows the order battles ended in, not the order they come in', () => {
  const wins = Array.from({ length: 10 }, (_, i) => duel(i + 1, 'me'));
  assert.equal(record({ challenges: [...wins, duel(6.5, 'rival', { createdAt: 0 })] }).bestStreak, 6, 'the loss started first but ended sixth');
});

test('battles still going on and battles of other players do not touch the streak', () => {
  const wins = Array.from({ length: 10 }, (_, i) => duel(i + 1, 'me'));
  const going = { ...duel(5.5, 'rival'), status: 'active', winnerId: undefined, final: undefined, finishedAt: undefined };
  const others = duel(5.5, 'rival', { hostId: 'ana', hostName: 'Ana' });
  for (const between of [going, others]) assert.equal(record({ challenges: [...wins.slice(0, 5), between, ...wins.slice(5)] }).bestStreak, 10);
});

test('a random battle won against a person is no win against the AI', () => {
  assert.equal(record({ challenges: [duel(1, 'me', { mode: 'random' })] }).aiRandomWins, 0);
});

test('only finished tournaments the player won count as crowns', () => {
  const tournament = (extra: any): any => ({ id: 't', size: 4, seats: [{ id: 'me' }, { id: 'ana' }], ...extra });
  const tournaments = [tournament({ status: 'running', champion: 0 }), tournament({ status: 'finished', champion: 1 }), tournament({ status: 'finished', champion: 0 })];
  assert.equal(record({ tournaments }).tournamentsWon, 1);
});

test('a finished tournament whose champion has no seat counts for nobody', () => {
  const seatless: any = { id: 't', status: 'finished', size: 4, champion: 2, seats: [{ id: 'me' }, { id: 'ana' }] };
  assert.equal(record({ tournaments: [seatless, IRIS_CROWN] }).tournamentsWon, 1);
});

test('flawless and low-level wins look at the player\'s own side and Pokémon in the result', () => {
  const low = (id: string, level: number) => ({ ...entry(25), id, level });
  const asGuest = (guestTeam: any[], fighters: string[], extra: any = {}) =>
    duel(1, 'me', { hostId: 'rival', hostName: 'Rival', guestId: 'me', guestName: 'Yo', hostTeam: [low('h0', 80)], guestTeam, final: { winner: 1, sides: [{ team: [{ uid: 'h0', hp: 0 }] }, { team: fighters.map((uid) => ({ uid, hp: 10 })) }] }, ...extra });
  const wins = (challenge: any) => { const { flawlessWins, lowLevelWins } = record({ challenges: [challenge] }); return { flawlessWins, lowLevelWins }; };
  assert.deepEqual(wins(asGuest([low('g0', 20), low('g1', 80)], ['g0'])), { flawlessWins: 1, lowLevelWins: 1 }, 'a Pokémon that stayed out of the battle does not count');
  assert.deepEqual(wins(asGuest([low('g0', 20), low('g1', 30)], ['g0', 'g1'])), { flawlessWins: 1, lowLevelWins: 0 }, 'level 30 is not below 30');
  assert.deepEqual(wins(asGuest([low('g0', 20)], ['x0'])), { flawlessWins: 1, lowLevelWins: 0 }, 'a result that does not name the player\'s Pokémon');
  assert.deepEqual(wins(asGuest([low('g0', 20)], [])), { flawlessWins: 0, lowLevelWins: 0 }, 'a result with no team for the player');
  assert.deepEqual(wins(asGuest([low('g0', 20)], [], { final: { winner: 1, sides: [] } })), { flawlessWins: 0, lowLevelWins: 0 }, 'a result with no sides');
});

test('a shiny recolor counts its Pokémon in shiny whatever other shinies the collection has', () => {
  const champion = { rankedFirst: true, wins: 30 };
  assert.ok(isUnlocked(record({ roster: [entry(25, { shiny: true }), entry(6, { shiny: true })], ...champion }), 'red_charizard_shiny'));
});

test('a trainer shows as unlocked once any one of its ways is done, or once it is owned', () => {
  const legends = record({ roster: [144, 145, 146].map((id) => entry(id, { rarity: 'legendary' })) });
  assert.equal(spriteProgress(legends).find((sprite) => sprite.key === 'cyrus')!.unlocked, true);
  const granted = recordOf({ trainer: { id: 'me', roster: [], wins: 0, losses: 0, owned: ['trainer:giovanni'] }, team: [], challenges: [], tournaments: [], rankedFirst: false });
  assert.equal(spriteProgress(granted).find((sprite) => sprite.key === 'giovanni')!.unlocked, true);
});

test('each trainer shows its group, its title and every way to unlock it', () => {
  const expected: Record<string, [string, string, unknown[][][]]> = {
    lenora: ['gym', 'Líder de gimnasio · Normal', [[['Pokémon tipo Normal en tu colección', 10]], [['Tener a Watchog en tu colección', 1], ['Pokémon tipo Normal en tu colección', 5]]]],
    kabu: ['gym', 'Líder de gimnasio · Fuego', [[['Pokémon tipo Fuego en tu colección', 15], ['Pokémon shiny tipo Fuego', 1]], [['Tener a Centiskorch en tu colección', 1], ['Pokémon tipo Fuego en tu colección', 8]]]],
    clay: ['gym', 'Líder de gimnasio · Tierra', [[['Pokémon tipo Tierra en tu colección', 6]], [['Tener a Excadrill en tu colección', 1], ['Pokémon tipo Tierra en tu colección', 3]]]],
    grimsley: ['elite', 'Alto Mando · Siniestro', [[['Pokémon tipo Siniestro en tu colección', 12], ['Victorias contra otros jugadores', 10]], [['Tener a Kingambit en tu colección', 1], ['Pokémon tipo Siniestro en tu colección', 6]]]],
    wallace: ['champion', 'Campeón', [[['Pokémon legendario de Hoenn', 1]], [['Tener a Ludicolo en tu colección', 1], ['Victorias contra otros jugadores', 10]]]],
    diantha: ['champion', 'Campeón', [[['Torneos ganados', 2]]]],
    kukui: ['champion', 'Campeón', [[['Victorias contra otros jugadores', 25]], [['Tener a Lycanroc en tu colección', 1], ['Victorias contra otros jugadores', 10]]]],
    hau: ['champion', 'Campeón', [[['Peleas contra otros jugadores', 50]], [['Tener a Decidueye en tu colección', 1], ['Victorias contra otros jugadores', 10]]]],
    leon: ['champion', 'Campeón', [[['Victorias seguidas contra otros jugadores', 10]], [['Tener a Charizard en tu colección', 1], ['Victorias contra otros jugadores', 10]]]],
    geeta: ['champion', 'Campeón', [[['Torneos ganados', 3]], [['Tener a Glimmora en tu colección', 1], ['Victorias contra otros jugadores', 10]]]],
    nemona: ['champion', 'Campeón', [[['Peleas contra otros jugadores', 100]], [['Tener a Pawmot en tu colección', 1], ['Victorias contra otros jugadores', 10]]]],
    kieran: ['champion', 'Campeón', [[['Torneos de 16 jugadores ganados', 1]]]],
    red: ['champion', 'Campeón', [[['Primer lugar del ranking', 1], ['Victorias contra otros jugadores', 15]], [['Especies registradas en la Pokédex', 250]], [['Tener a Snorlax en tu colección', 1], ['Victorias contra otros jugadores', 10]]]],
    archer: ['villain', 'Comandante de equipo villano', [[['Ganarle a la IA en Difícil o más difícil', 1]], [['Tener a Houndoom en tu colección', 1], ['Ganarle a la IA en Normal o más difícil', 1]]]],
    archie: ['villain', 'Jefe de equipo villano', [[['Ganarle a la IA en Muy difícil o más difícil', 1]], [['Tener a Sharpedo en tu colección', 1], ['Ganarle a la IA en Difícil o más difícil', 1]]]],
    ghetsis: ['villain', 'Jefe legendario', [[['Ganarle a la IA en Skynet o más difícil', 1]], [['Tener a Hydreigon en tu colección', 1], ['Ganarle a la IA en Muy difícil o más difícil', 1]]]],
    atticus: ['villain', 'Jefe del Team Star', [[['Victorias contra la IA en batalla aleatoria', 5]], [['Tener a Revavroom en tu colección', 1], ['Ganarle a la IA en Normal o más difícil', 1]]]],
    cheryl: ['villain', 'Compañero de Sinnoh', [[['Victoria contra la IA en batalla aleatoria', 1]]]],
    cyrus: ['villain', 'Jefe de equipo villano', [[['Ganarle a la IA en Muy difícil o más difícil', 1]], [['Pokémon legendarios en tu colección', 3]], [['Tener a Honchkrow en tu colección', 1], ['Ganarle a la IA en Difícil o más difícil', 1]]]],
    lusamine: ['villain', 'Jefe de equipo villano', [[['Ganarle a la IA en Muy difícil o más difícil', 1]], [['Pokémon legendarios en tu colección', 3]], [['Tener a Bewear en tu colección', 1], ['Ganarle a la IA en Difícil o más difícil', 1]]]],
    rose: ['villain', 'Jefe legendario', [[['Ganarle a la IA en Skynet o más difícil', 1]], [['Tokens en PokeTokenBar (10.000 millones)', 10_000_000_000]], [['Tener a Copperajah en tu colección', 1], ['Ganarle a la IA en Muy difícil o más difícil', 1]]]],
    collector: ['special', 'Especial', [[['Pokémon shiny en tu colección', 1]]]],
    colress: ['special', 'Especial', [[['Pokémon shiny en tu colección', 5]]]],
    mustard: ['special', 'Especial', [[['Pokémon shiny en tu colección', 15]]]],
    rich_m: ['special', 'Especial', [[['Tokens en PokeTokenBar (1.000 millones)', 1_000_000_000]]]],
    rich_f: ['special', 'Especial', [[['Tokens en PokeTokenBar (1.000 millones)', 1_000_000_000]]]],
    cheren: ['special', 'Especial', [[['Equipo de 6 sin tipos repetidos', 1]]]],
    emmet: ['special', 'Especial', [[['Victoria sin que se debilite ninguno de tus Pokémon', 1]]]],
    bede: ['special', 'Especial', [[['Victoria con Pokémon de nivel menor a 30 en tu save', 1]]]],
    lusamine_nihilego: ['villain', 'Jefe de equipo villano · variante de colores', [[['Desbloquear a Lusamine', 1], ['Tener a Nihilego en tu colección', 1]], [['Desbloquear a Lusamine', 1], ['Ultraentes distintos en tu colección', 3, 'Cuentan: Nihilego, Buzzwole, Pheromosa, Xurkitree, Celesteela, Kartana, Guzzlord, Poipole, Naganadel, Stakataka, Blacephalon']]]],
    hiker_ting_lu: ['class', 'Montañero · variante de colores', [[['Desbloquear a Montañero', 1], ['Tener a Ting-Lu en tu colección', 1]], [['Desbloquear a Montañero', 1], ['Tesoros funestos distintos en tu colección', 2, 'Cuentan: Wo-Chien, Chien-Pao, Ting-Lu, Chi-Yu']]]],
    red_charizard_shiny: ['champion', 'Campeón · variante shiny', [[['Desbloquear a Red', 1], ['Tener a Charizard shiny en tu colección', 1]]]],
    ace_trainer_m__forest: ['variant', 'Variante Bosque', [[['Desbloquear a Entrenador guay', 1], ['Pokémon tipo Planta en tu colección', 5]]]],
    iris__sapphire: ['shop', 'Tienda · Mítico', [[['Desbloquear a Iris', 1], ['Comprarlo en tu perfil por 1000 M de tokens', 1]]]],
  };
  const progress = spriteProgress(record());
  for (const [key, [group, title, ways]] of Object.entries(expected)) {
    const sprite = progress.find((candidate) => candidate.key === key)!;
    assert.deepEqual([sprite.group, sprite.title, waysOf(key, progress)], [group, title, ways], key);
  }
});

test('a recolor takes the rarity of its original trainer', () => {
  const rarities = Object.fromEntries(spriteProgress(record()).map((sprite) => [sprite.key, sprite.rarity]));
  assert.deepEqual([rarities.mysterious_sisters_pecharunt, rarities.ace_trainer_m, rarities.brock], ['epic', 'rare', 'rare']);
});

test('a locked trainer shows the way closest to done, and the first one while none has started', () => {
  const rock = record({ roster: [74, 75, 76, 95].map((id) => entry(id)) });
  assert.deepEqual(spriteProgress(rock).find((sprite) => sprite.key === 'gordie')!.goals.map((goal) => [goal.text, goal.have]), [['Tener a Coalossal en tu colección', 0], ['Pokémon tipo Roca en tu colección', 4]]);
  assert.deepEqual(spriteProgress(record()).find((sprite) => sprite.key === 'cyrus')!.goals.map((goal) => goal.text), ['Ganarle a la IA en Muy difícil o más difícil']);
});

test('a recolor needs one whole way of its original, not a goal from each', () => {
  assert.ok(!isUnlocked(record({ roster: [entry(9)], rankedFirst: true }), 'red_blue'), 'first in the ranking without the 15 wins');
});

test('a bought shop recolor, or one whose original is unlocked, marks the original step as done', () => {
  const firstStep = (source: any) => spriteProgress(source).find((sprite) => sprite.key === 'iris__sapphire')!.goals[0].have;
  assert.equal(firstStep(record({ tournaments: [IRIS_CROWN] })), 1, 'Iris unlocked');
  const bought = recordOf({ trainer: { id: 'me', roster: [], wins: 0, losses: 0, owned: ['trainer:iris__sapphire'] }, team: [], challenges: [], tournaments: [], rankedFirst: false });
  assert.equal(firstStep(bought), 1, 'bought before Iris was unlocked');
});

test('villain bosses unlock by beating the AI at their level, or with their Pokémon and a win one level lower', () => {
  const beat = (ai: string, roster: any[] = []) => record({ roster, challenges: [duel(1, 'me', { ai, guestId: `ai:${ai}` })] });
  assert.ok(isUnlocked(beat('veryhard'), 'cyrus'));
  assert.ok(isUnlocked(beat('veryhard'), 'lusamine'));
  assert.ok(isUnlocked(beat('skynet'), 'rose'));
  assert.ok(isUnlocked(beat('veryhard', [entry(635)]), 'ghetsis'), 'Hydreigon and a win on Muy difícil');
  assert.ok(isUnlocked(beat('hard', [entry(319)]), 'archie'), 'Sharpedo and a win on Difícil');
  assert.ok(isUnlocked(beat('mid', [entry(966)]), 'atticus'), 'Revavroom and a win on Normal');
});
