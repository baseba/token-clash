import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dexNumber, distinctSpecies, speciesInForm, moveOrigins, speciesData, speciesIdByName } from '../../catalog/domain/creatures.js';
import { rng, type Random } from '../../shared/domain/random.js';
import { moveData } from '../../combat/domain/moves.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { fitToParty, floorAt, levelCap, roomsAt, type Floor } from './floors.js';
import type { AiLevel } from '../../combat/domain/ai.js';
import { alwaysDamages } from '../../combat/domain/random-party.js';
import { boosterOf } from '../../catalog/domain/held-items.js';
import { DEX_LIMIT } from '../../catalog/domain/pokedex.js';
import { baseStatTotal, evolutionPath, lineOf } from './growth.js';
import { foePicks, foeTeam } from './foe-team.js';

test('a floor team has its size and level, the ace on top, every member at the form of its level', () => {
  const floor = floorAt(12, 25, 'mid', 's');
  const team = foeTeam(floor, 'mid', rng(1));
  assert.equal(team.length, floor.teamSize);
  assert.equal(team.at(-1)?.battleLevel, floor.level);
  assert.ok(team.every((mon) => (mon.battleLevel ?? 0) <= floor.level && (mon.battleLevel ?? 0) >= floor.level - 2));
  assert.ok(team.every((mon) => mon.moveset?.length));
});

test('a gym leader brings Pokémon of its type', () => {
  const floor = floorAt(5, 25, 'mid', 's');
  for (let seed = 0; seed < 10; seed++) {
    const team = foeTeam(floor, 'mid', rng(seed));
    assert.ok(team.every((mon) => speciesData(mon.finalID)?.types.includes(floor.type as string)), `${seed}`);
  }
});

test('a themed rival brings only Pokémon that already have its type at their level: Primeape for Fighting, never Chimchar', () => {
  const fighting = { ...floorAt(12, 50, 'mid', 's'), types: ['fighting'], species: [], signature: null };
  const lines = new Set<number>();
  for (const level of [8, 14, 20, 30]) {
    for (let seed = 0; seed < 30; seed++) {
      for (const mon of foeTeam({ ...fighting, level }, 'mid', rng(seed))) {
        assert.ok(speciesData(mon.finalID)?.types.includes('fighting'), `${level}:${seed} ${speciesData(mon.finalID)?.name}`);
        lines.add(evolutionPath(mon.finalID)[0]);
      }
    }
  }
  assert.ok(lines.has(speciesIdByName('Mankey') as number), 'Mankey is Fighting from the start');
});

test('regional forms join the draw by their own types and climb their own line', () => {
  const steel = { ...floorAt(20, 50, 'mid', 's'), types: ['steel'], species: [], signature: null };
  const drawn = Array.from({ length: 40 }, (_, seed) => foeTeam({ ...steel, level: 30 }, 'mid', rng(seed))).flat();
  const regional = drawn.filter((mon) => dexNumber(mon.finalID) !== mon.finalID || dexNumber(mon.baseID) !== mon.baseID);
  assert.ok(regional.length > 0, 'some steel rival is a regional form, or comes from one');
  assert.ok(drawn.every((mon) => speciesData(mon.finalID)?.types.includes('steel')));
  const meowth = speciesIdByName('Meowth de Galar') as number;
  const early = Array.from({ length: 40 }, (_, seed) => foeTeam({ ...steel, level: 12 }, 'mid', rng(seed))).flat().filter((mon) => mon.baseID === meowth);
  assert.ok(early.length > 0 && early.every((mon) => mon.finalID === meowth), 'below level 28 the Perrserker line is a Galarian Meowth, never the regular one');
});

test('the first floors have no Ghosts nor legendaries: early moves could not touch them', () => {
  for (let floorNumber = 1; floorNumber <= 4; floorNumber++) {
    for (let seed = 0; seed < 15; seed++) {
      const team = foeTeam(floorAt(floorNumber, 25, 'hard', 's'), 'hard', rng(seed));
      for (const mon of team) {
        const data = speciesData(mon.finalID);
        assert.ok(!data?.types.includes('ghost'), `${floorNumber}:${seed} ${data?.name}`);
        assert.ok(data!.stats.reduce((sum, stat) => sum + stat, 0) < 580, `${floorNumber}:${seed} ${data?.name}`);
      }
    }
  }
});

test('the hard difficulties train their Pokémon; the easy ones do not', () => {
  assert.ok(foeTeam(floorAt(15, 25, 'hard', 's'), 'hard', rng(1)).every((mon) => mon.natureChoice && mon.evs));
  assert.ok(foeTeam(floorAt(15, 25, 'easy', 's'), 'easy', rng(1)).every((mon) => !mon.natureChoice && !mon.evs));
  assert.ok(foeTeam(floorAt(14, 25, 'easy', 's', 'tough'), 'easy', rng(1)).every((mon) => mon.natureChoice && mon.evs), 'a tough room is always trained');
});

test('a team never brings the same form twice, and a calm rival brings weaker species than a tough one', () => {
  for (const seed of ['a', 'b', 'd', 'e', 'f', 'g']) {
    for (const floor of [4, 9, 14]) {
      const teamOf = (room: 'calm' | 'tough') => foeTeam(floorAt(floor, 25, 'mid', seed, room), 'mid', rng(`${seed}:${floor}`));
      for (const team of [teamOf('calm'), teamOf('tough')]) assert.equal(new Set(team.map((mon) => mon.finalID)).size, team.length, `${seed} ${floor}`);
      const power = (team: RosterEntry[]) => team.reduce((sum, mon) => sum + baseStatTotal(mon.finalID), 0) / team.length;
      assert.ok(power(teamOf('tough')) > power(teamOf('calm')), `${seed} ${floor}`);
    }
  }
});

const partyWith = (iv: number, evs: number) => Array.from({ length: 3 }, () => ({
  ivs: { hp: iv, atk: iv, def: iv, satk: iv, sdef: iv, spd: iv },
  evs: { hp: 0, atk: evs / 2, def: 0, satk: 0, sdef: 0, spd: evs / 2 },
}));

test('a rival has IVs around your party and, trained, fewer EVs than yours: it spends them better and has the right nature', () => {
  const floor = floorAt(15, 25, 'hard', 's');
  const total = (evs: object | undefined) => Object.values(evs ?? {}).reduce((sum: number, value: number) => sum + value, 0);
  for (let seed = 0; seed < 10; seed++) {
    const team = foeTeam(floor, 'hard', rng(seed), partyWith(12, 64));
    for (const mon of team) {
      assert.deepEqual(mon.battleIvs, mon.ivs);
      assert.ok(Object.values(mon.ivs).every((iv) => iv >= 12 - 3 + 2 && iv <= 12 + 3 + 2), `${seed} ${JSON.stringify(mon.ivs)}`);
      assert.equal(total(mon.evs), 48);
    }
    assert.ok(foeTeam(floor, 'hard', rng(seed), partyWith(12, 0)).every((mon) => total(mon.evs) === 0), 'no EVs of yours, none of theirs');
  }
  const easy = foeTeam(floorAt(14, 25, 'easy', 's'), 'easy', rng(1), partyWith(20, 0));
  assert.ok(easy.every((mon) => Object.values(mon.ivs).every((iv) => iv <= 20 - 6 + 3)));
});

test('the first floors bring only level moves; later rivals also know taught moves, stronger the higher they are', () => {
  const taught = (floorNumber: number, seed: number) => {
    const floor = floorAt(floorNumber, 50, 'hard', 's');
    return foeTeam(floor, 'hard', rng(seed)).flatMap((mon) => {
      const origins = moveOrigins({ finalID: mon.finalID });
      return (mon.moveset ?? []).filter((id) => origins.get(id)?.origin !== 'level').map((id) => ({ id, level: mon.battleLevel ?? 0 }));
    });
  };
  for (let seed = 0; seed < 8; seed++) assert.deepEqual(taught(1, seed), [], `${seed}`);
  const late = Array.from({ length: 8 }, (_, seed) => taught(30, seed)).flat();
  assert.ok(late.length > 0);
  for (const move of [...late, ...Array.from({ length: 8 }, (_, seed) => taught(12, seed)).flat()]) assert.ok((moveData(move.id)?.power ?? 0) <= 45 + move.level * 1.2, move.id);
});

test('a rival is a draw, not the best of its theme: many species come across seeds, and few of them again once you met them', () => {
  const floor = floorAt(18, 50, 'hard', 'w', 'tough');
  const lines = Array.from({ length: 60 }, (_, seed) => foeTeam(floor, 'hard', rng(seed)).map((mon) => evolutionPath(mon.finalID)[0]));
  assert.ok(new Set(lines.flat()).size >= floor.teamSize * 2 + 2, `${new Set(lines.flat()).size}`);
  const met = lines[0];
  const again = Array.from({ length: 60 }, (_, seed) => foeTeam(floor, 'hard', rng(seed), [], met)).flat().filter((mon) => met.includes(evolutionPath(mon.finalID)[0])).length;
  const before = lines.flat().filter((line) => met.includes(line)).length;
  assert.ok(again < before / 2, `${again} vs ${before}`);
});

test('a themed class brings at most two of its own species and fills up with others of their types', () => {
  for (let seed = 0; seed < 10; seed++) {
    const floor = floorAt(20, 50, 'mid', `g${seed}`, 'hideout');
    if (!floor.species.length) continue;
    const own = floor.species.map((id) => evolutionPath(id)[0]);
    const team = foeTeam(floor, 'mid', rng(seed));
    assert.ok(team.filter((mon) => own.includes(evolutionPath(mon.finalID)[0])).length <= 2, `${seed}`);
    assert.equal(team.length, floor.teamSize);
  }
});

test('the draw does not narrow with difficulty, but a harder rival picks the best three of it; a leader always brings its ace', () => {
  const route = floorAt(19, 50, 'mid', 's');
  const lines = (difficulty: 'easy' | 'skynet') => new Set(Array.from({ length: 20 }, (_, seed) => foeTeam(route, difficulty, rng(seed)).map((mon) => evolutionPath(mon.finalID)[0])).flat()).size;
  assert.ok(lines('skynet') >= lines('easy') - 3, `${lines('skynet')} vs ${lines('easy')}`);
  const team = foeTeam(route, 'mid', rng(1));
  const worth = (index: number) => baseStatTotal(team[index].finalID) * (team[index].battleLevel ?? 0);
  const strongest = team.map((_, index) => index).sort((a, b) => worth(b) - worth(a)).slice(0, 3).sort().join();
  const picked = (difficulty: 'easy' | 'skynet') => Array.from({ length: 40 }, (_, seed) => foePicks(route, team, difficulty, rng(seed), 3, []).sort().join());
  assert.ok(picked('skynet').filter((three) => three === strongest).length > picked('easy').filter((three) => three === strongest).length);
  assert.ok(new Set(picked('easy')).size > 2, 'an easy rival mixes its three');
  const gym = floorAt(25, 50, 'veryhard', 's');
  const gymTeam = foeTeam(gym, 'veryhard', rng(1));
  assert.ok(Array.from({ length: 20 }, (_, seed) => foePicks(gym, gymTeam, 'easy', rng(seed), 3, [])).every((three) => three.length === 3 && new Set(three).size === 3 && three.includes(gymTeam.length - 1)));
});

test('later rivals hold items: a gym leader\'s ace first, whole teams of the last bosses, and never on easy', () => {
  assert.ok(foeTeam(floorAt(3, 50, 'hard', 's'), 'hard', rng(1)).every((mon) => !mon.heldItem));
  const gym = foeTeam(floorAt(10, 50, 'hard', 's'), 'hard', rng(1));
  assert.ok(gym.at(-1)?.heldItem && gym.slice(0, -1).every((mon) => !mon.heldItem));
  assert.ok(foeTeam(floorAt(30, 50, 'hard', 's'), 'hard', rng(1)).every((mon) => mon.heldItem));
  assert.ok(foeTeam(floorAt(30, 50, 'easy', 's'), 'easy', rng(1)).every((mon) => !mon.heldItem));
});

test('a team always finishes drawing, even when its theme has fewer distinct forms than it wants (Drayden on floor 35 hung the server)', () => {
  const floor = fitToParty(floorAt(35, 50, 'mid', 's2'), [levelCap(35), levelCap(35), levelCap(35) - 1]);
  const team = foeTeam(floor, 'mid', rng('s2:35:null'));
  assert.ok(team.length >= 3 && team.length <= floor.teamSize);
  assert.equal(new Set(team.map((mon) => mon.finalID)).size, team.length);
});

test('the rivals of a climb bring Pokémon of every generation, aces included', () => {
  const later = new Set<number>();
  for (let run = 0; run < 12; run++) {
    const seed = `gen-${run}`;
    for (let floorNumber = 1; floorNumber <= 50; floorNumber++) {
      for (const room of roomsAt(floorNumber, 50, seed)) {
        const floor = floorAt(floorNumber, 50, 'hard', seed, room);
        const team = foeTeam(floor, 'hard', rng(`${seed}:${floorNumber}:${room}`));
        assert.ok(team.every((mon) => dexNumber(mon.finalID) <= DEX_LIMIT && dexNumber(mon.baseID) <= DEX_LIMIT), `${seed} ${floorNumber} ${room}: ${team.map((mon) => mon.finalID)}`);
        for (const mon of team) if (dexNumber(mon.finalID) > 649) later.add(mon.finalID);
      }
    }
  }
  assert.ok(later.size >= 40, `${later.size} species after the fifth generation`);
});

test('the same rival on the same floor brings different teams from one climb to the next', () => {
  const floor = floorAt(30, 50, 'mid', 'same');
  const teams = new Set(Array.from({ length: 30 }, (_, seed) => foeTeam(floor, 'mid', rng(seed)).map((mon) => mon.finalID).sort().join()));
  assert.ok(teams.size >= 27, `${teams.size} distinct teams of 30`);
});

test('a sharp rival sends out the Pokémon that matches up best against your party', () => {
  const ivs = { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 };
  const member = (name: string): RosterEntry => {
    const finalID = speciesIdByName(name) as number;
    return { id: name, finalID, baseID: finalID, rarity: 'common', shiny: false, level: 30, ivs };
  };
  const team = [member('Squirtle'), member('Charmander')];
  const route = { kind: 'trainer', room: 'trainer', signature: null } as const;
  const leads = (party: string[]) => new Set(Array.from({ length: 20 }, (_, seed) => foePicks(route, team, 'skynet', rng(seed), 1, party.map((name) => speciesIdByName(name) as number))[0]));
  assert.deepEqual(leads(['Vulpix', 'Ponyta']), new Set([0]), 'Water against a Fire party');
  assert.deepEqual(leads(['Oddish', 'Bellsprout']), new Set([1]), 'Fire against a Grass party');
});

const always = (value: number): Random => () => value;
const routeFloor: Floor = { ...floorAt(1, 50, 'hard', 's'), types: [] };
const gymFloor: Floor = { ...floorAt(5, 50, 'hard', 's'), signature: null, types: [] };
const idOf = (name: string) => speciesIdByName(name) as number;
const namesOf = (team: RosterEntry[]) => team.map((mon) => speciesData(mon.finalID)?.name);
const sameIvs = (iv: number) => ({ hp: iv, atk: iv, def: iv, satk: iv, sdef: iv, spd: iv });
const partyOf = (iv: number, atkEvs: number) => [{ ivs: sameIvs(iv), evs: { hp: 0, atk: atkEvs, def: 0, satk: 0, sdef: 0, spd: 0 } }];

test('with the luckiest draw a rival brings the strongest that fit its floor: up to 300 + 8 per level, 40 more in a tough room', () => {
  assert.deepEqual(namesOf(foeTeam({ ...routeFloor, number: 20, level: 20 }, 'hard', always(0))), ['Lunatone', 'Solrock', 'Tropius'], 'all 460, the cap of level 20');
  assert.deepEqual(namesOf(foeTeam({ ...routeFloor, number: 20, level: 20, strength: 'strong' }, 'hard', always(0))), ['Pinsir', 'Scyther', 'Heracross'], 'all 500');
  assert.deepEqual(namesOf(foeTeam({ ...routeFloor, number: 20, level: 30 }, 'hard', always(0))), ['Lapras', 'Gyarados', 'Código Cero']);
  assert.deepEqual(namesOf(foeTeam({ ...routeFloor, number: 20, level: 30, strength: 'weak' }, 'hard', always(0))), ['Vivillon', 'Ponyta', 'Crocalor'], 'a calm room only draws from the weaker half');
});

test('a theme with fewer than twelve Pokémon under the cap still draws from its twelve weakest', () => {
  const team = foeTeam({ ...routeFloor, number: 6, level: 10, types: ['dragon'] }, 'hard', always(0));
  assert.deepEqual(namesOf(team), ['Druddigon', 'Turtonator', 'Zygarde al 10 % (Agrupamiento)']);
  assert.ok(team.some((mon) => baseStatTotal(mon.finalID) > 380), 'one above the cap of level 10');
});

test('legendaries come from floor 40 or with the champion, and a Pokémon of 580 counts as one', () => {
  const flying = { ...routeFloor, level: 60, types: ['flying'] };
  assert.deepEqual(namesOf(foeTeam({ ...flying, number: 39 }, 'hard', always(0))), ['Archeops', 'Celesteela', 'Ferrocuello'], 'none of 580 or more');
  assert.deepEqual(namesOf(foeTeam({ ...flying, number: 40 }, 'hard', always(0))), ['Lugia', 'Ho-Oh', 'Rayquaza']);
  const champion = { ...floorAt(25, 50, 'hard', 's'), signature: null, types: ['flying'], number: 30, level: 60, teamSize: 3 };
  assert.equal(champion.kind, 'champion');
  assert.deepEqual(namesOf(foeTeam(champion, 'hard', always(0))), ['Lugia', 'Ho-Oh', 'Rayquaza']);
});

test('Ghosts come from level 15 on, when the climb has moves that touch them', () => {
  const ghosts = (level: number) => Array.from({ length: 30 }, (_, seed) => foeTeam({ ...routeFloor, number: 8, level, types: ['ghost', 'dark'] }, 'hard', rng(seed)))
    .flat()
    .filter((mon) => speciesData(mon.finalID)?.types.includes('ghost')).length;
  assert.equal(ghosts(14), 0);
  assert.ok(ghosts(15) > 0);
});

test('a rival has IVs around your party, lower on mid, higher in a tough room and higher still with a boss', () => {
  const ivsOf = (floor: Floor, difficulty: AiLevel, roll: number) => foeTeam({ ...floor, number: 20, level: 20, teamSize: 1 }, difficulty, always(roll), partyOf(15, 0))[0].ivs;
  assert.deepEqual(ivsOf(routeFloor, 'mid', 0.5), sameIvs(12));
  assert.deepEqual(ivsOf(routeFloor, 'mid', 0), sameIvs(9), 'three below at the lowest roll');
  assert.deepEqual(ivsOf(routeFloor, 'mid', 0.999), sameIvs(15), 'three above at the highest');
  assert.deepEqual(ivsOf({ ...routeFloor, strength: 'strong' }, 'hard', 0.5), sameIvs(16));
  assert.deepEqual(ivsOf(gymFloor, 'hard', 0.5), sameIvs(17));
});

test('a trained rival puts its EVs on its attack and speed first, then on HP, from a share of yours by difficulty', () => {
  const delibird = { ...routeFloor, number: 12, level: 20, teamSize: 1, species: [idOf('Delibird')], trained: true };
  const mid = foeTeam(delibird, 'mid', rng(1), partyOf(15, 100))[0];
  assert.deepEqual(mid.evs, { hp: 0, atk: 0, def: 0, satk: 30, sdef: 0, spd: 30 }, 'mid takes 60% of your 100');
  assert.equal(mid.natureChoice, 'modest');
  assert.deepEqual(foeTeam(delibird, 'hard', rng(1), partyOf(15, 510))[0].evs, { hp: 0, atk: 0, def: 0, satk: 192, sdef: 0, spd: 191 }, 'hard takes 75% of your 510');
});

test('a rival is a plain Pokémon of the floor: common, not shiny, with nothing learned outside its level and an id of its own', () => {
  const team = foeTeam({ ...routeFloor, number: 12, level: 30, teamSize: 4 }, 'hard', rng(1));
  assert.ok(team.every((mon) => mon.rarity === 'common' && !mon.shiny && mon.learned?.length === 0));
  assert.equal(new Set(team.map((mon) => mon.id)).size, 4);
  assert.ok(team.every((mon) => mon.id.startsWith('tower-12-')));
});

test('the team goes from the weakest species to the strongest, and a leader closes with its signature Pokémon', () => {
  for (let seed = 0; seed < 10; seed++) {
    const totals = foeTeam({ ...routeFloor, number: 30, level: 60, teamSize: 5 }, 'hard', rng(seed)).map((mon) => baseStatTotal(mon.finalID));
    assert.deepEqual(totals, [...totals].sort((a, b) => a - b), `${seed}`);
  }
  const leader = { ...gymFloor, number: 20, level: 40, teamSize: 3, signature: idOf('Gyarados') };
  assert.equal(foeTeam(leader, 'hard', rng(1)).at(-1)?.finalID, idOf('Gyarados'));
});

test('a team never repeats a form, its signature\'s included: two Eeveelutions are one Eevee before they evolve', () => {
  const leader = { ...gymFloor, number: 6, level: 20, teamSize: 2, signature: idOf('Vaporeon'), species: [idOf('Jolteon')] };
  for (let seed = 0; seed < 5; seed++) assert.equal(new Set(foeTeam(leader, 'hard', rng(seed)).map((mon) => mon.finalID)).size, 2, `${seed}`);
  const route = { ...routeFloor, number: 6, level: 20, teamSize: 3, species: [idOf('Jolteon'), idOf('Flareon')] };
  for (let seed = 0; seed < 5; seed++) assert.equal(new Set(foeTeam(route, 'hard', rng(seed)).map((mon) => mon.finalID)).size, 3, `${seed}`);
});

test('a class with species of its own brings one or two of them, evolved to the level', () => {
  const own = ['Charizard', 'Blastoise', 'Venusaur', 'Gengar'].map(idOf);
  const counts = Array.from({ length: 20 }, (_, seed) => {
    const team = foeTeam({ ...routeFloor, number: 20, level: 40, teamSize: 4, types: ['ice'], species: own.map((final) => evolutionPath(final)[0]) }, 'hard', rng(seed));
    return team.filter((mon) => own.includes(mon.finalID)).length;
  });
  assert.ok(counts.every((count) => count === 1 || count === 2), `${counts}`);
  assert.ok(counts.includes(1) && counts.includes(2), `${counts}`);
  const alone = foeTeam({ ...routeFloor, number: 20, level: 40, teamSize: 1, species: [idOf('Charmander')] }, 'hard', rng(1));
  assert.deepEqual(namesOf(alone), ['Charizard']);
});

test('rivals hold items: a leader\'s ace from floor 6, its whole team from 26, a route ace from 30 or 12 in a tough room, five floors later on mid', () => {
  const holders = (floor: Floor, number: number, difficulty: AiLevel = 'hard') => foeTeam({ ...floor, number, level: 30, teamSize: 3 }, difficulty, rng(1)).map((mon) => !!mon.heldItem);
  assert.deepEqual(holders(gymFloor, 5), [false, false, false]);
  assert.deepEqual(holders(gymFloor, 6), [false, false, true]);
  assert.deepEqual(holders(gymFloor, 25), [false, false, true]);
  assert.deepEqual(holders(gymFloor, 26), [true, true, true]);
  assert.deepEqual(holders(gymFloor, 10, 'mid'), [false, false, false]);
  assert.deepEqual(holders(gymFloor, 11, 'mid'), [false, false, true]);
  assert.deepEqual(holders(routeFloor, 29), [false, false, false]);
  assert.deepEqual(holders(routeFloor, 30), [false, false, true]);
  assert.deepEqual(holders(routeFloor, 12), [false, false, false]);
  assert.deepEqual(holders({ ...routeFloor, strength: 'strong' }, 11), [false, false, false]);
  assert.deepEqual(holders({ ...routeFloor, strength: 'strong' }, 12), [false, false, true]);
});

test('a held item boosts one of the holder\'s attacks or is a general one, stronger ones from floor 20', () => {
  const GENERAL = ['leftovers', 'sitrus-berry'];
  const EARLY = ['muscle-band', 'wise-glasses'];
  const LATE = ['life-orb', 'expert-belt', 'focus-sash', 'rocky-helmet'];
  const itemsOn = (number: number) => Array.from({ length: 40 }, (_, seed) => foeTeam({ ...gymFloor, number, level: 30, teamSize: 4 }, 'skynet', rng(seed))).flat();
  for (const [number, extra] of [[19, EARLY], [20, LATE]] as const) {
    const seen = new Set<string>();
    for (const mon of itemsOn(number).filter((member) => member.heldItem)) {
      const item = mon.heldItem as string;
      seen.add(item);
      if ([...GENERAL, ...extra].includes(item)) continue;
      const boosted = (mon.moveset ?? []).filter(alwaysDamages).map((move) => boosterOf(moveData(move)?.type ?? ''));
      assert.ok(boosted.includes(item), `${number}: ${item} on ${mon.moveset}`);
    }
    for (const item of [...GENERAL, ...extra]) assert.ok(seen.has(item), `${number}: ${item} never came`);
    assert.ok(seen.size > GENERAL.length + extra.length, `${number}: no booster came`);
  }
});

test('from floor 3 a rival is taught one move every twelve floors, one more as a leader, in a tough room or on skynet, up to two, or three for a leader', () => {
  const taught = (floor: Floor, number: number, difficulty: AiLevel = 'hard') =>
    (foeTeam({ ...floor, number, level: 20, teamSize: 1, species: [idOf('Delibird')] }, difficulty, rng(1))[0].moveset?.length ?? 0) - 1;
  const tough = { ...routeFloor, strength: 'strong' } as const;
  assert.equal(taught(tough, 2), 0);
  assert.equal(taught(tough, 3), 1);
  assert.equal(taught(tough, 30, 'easy'), 0, 'never on easy');
  assert.equal(taught(routeFloor, 11), 0);
  assert.equal(taught(routeFloor, 12), 1);
  assert.equal(taught(routeFloor, 24), 2);
  assert.equal(taught(routeFloor, 36), 2);
  assert.equal(taught(routeFloor, 12, 'skynet'), 2);
  assert.equal(taught(gymFloor, 12), 2);
  assert.equal(taught(gymFloor, 24), 3);
  assert.equal(taught(gymFloor, 36), 3);
});

test('a rival is taught one of its four best moves under the power of its level: machines first, tutors and egg moves from floor 10', () => {
  const taughtOn = (number: number) => new Set(Array.from({ length: 30 }, (_, seed) =>
    foeTeam({ ...routeFloor, number, level: 25, teamSize: 1, species: [idOf('Delibird')] }, 'skynet', rng(seed))[0].moveset?.slice(1) ?? []).flat());
  assert.deepEqual([...taughtOn(9)].sort(), ['aerial-ace', 'brick-break', 'frost-breath', 'pluck'], 'machines, by power, accuracy and type');
  assert.deepEqual([...taughtOn(10)].sort(), ['aerial-ace', 'aurora-beam', 'ice-punch', 'pluck'], 'Ice Punch has 75, the most a level 25 is taught');
});

test('a rival that knows four moves trades its weakest attack for a stronger one, or else a status move if it keeps two attacks', () => {
  const at30 = (name: string) => foeTeam({ ...routeFloor, number: 12, level: 30, teamSize: 1, species: [idOf(name)] }, 'hard', rng(1))[0].moveset;
  assert.deepEqual(at30('Venusaur'), ['double-edge', 'growth', 'sweet-scent', 'venoshock'], 'Venoshock for Razor Leaf');
  assert.deepEqual(at30('Arcanine'), ['flame-charge', 'flame-burst', 'take-down', 'fire-fang'], 'its attacks beat Flame Charge, so Agility goes');
  assert.deepEqual(at30('Alakazam'), ['reflect', 'psybeam', 'ally-switch', 'miracle-eye'], 'Psybeam is its only attack and the best it could learn');
});

test('a taught move must beat the weakest attack, not tie it, and only takes a status move\'s place while two attacks stay', () => {
  const at20 = (name: string) => foeTeam({ ...routeFloor, number: 12, level: 20, teamSize: 1, species: [idOf(name)] }, 'hard', rng(1))[0].moveset;
  assert.deepEqual(at20('Arbok'), ['acid', 'bulldoze', 'glare', 'bite'], 'Bulldoze only ties Acid with its type bonus, so Screech goes');
  assert.deepEqual(at20('Venusaur'), ['razor-leaf', 'take-down', 'knock-off', 'poison-powder'], 'Knock Off is weaker than Razor Leaf, and two attacks stay without Sleep Powder');
  assert.deepEqual(at20('Raticate'), ['scary-face', 'sucker-punch', 'hyper-fang', 'cut'], 'never Snore, which only hits while asleep');
});

test('a rival never brings the same form twice, even from two of its own species', () => {
  const team = foeTeam({ ...routeFloor, number: 6, level: 10, teamSize: 3, species: [idOf('Eevee'), idOf('Eevee')] }, 'hard', always(0.5));
  assert.deepEqual(namesOf(team), ['Eevee', 'Fuecoco', 'Sprigatito']);
});

test('a rival\'s own Pikachu grows into the Raichu of its line, never the Alolan one', () => {
  const raichus = new Set(Array.from({ length: 30 }, (_, seed) => foeTeam({ ...routeFloor, number: 20, level: 40, teamSize: 1, species: [idOf('Pikachu')] }, 'hard', rng(seed))[0].finalID));
  assert.deepEqual([...raichus], [idOf('Raichu')]);
});

test('a rival brings no more than its team size, even of its own species', () => {
  const team = foeTeam({ ...routeFloor, number: 6, level: 30, teamSize: 1, species: [idOf('Charizard'), idOf('Blastoise')] }, 'hard', always(0.99));
  assert.equal(team.length, 1);
});

test('the ace of a tough room fights one level above its floor', () => {
  assert.deepEqual(foeTeam({ ...routeFloor, number: 20, level: 20, strength: 'strong' }, 'hard', always(0)).map((mon) => mon.level), [20, 20, 21]);
  assert.deepEqual(foeTeam({ ...routeFloor, number: 20, level: 20 }, 'hard', always(0)).map((mon) => mon.level), [20, 20, 20]);
});

test('a weak rival draws from the weaker half of its options', () => {
  assert.deepEqual(namesOf(foeTeam({ ...routeFloor, number: 20, level: 10, strength: 'weak' }, 'hard', always(0))), ['Tandemaus', 'Sizzlipede', 'Mankey']);
});

test('a rival taught no move spends no draw on moves, so its IVs come from the next draws', () => {
  const [raticate] = foeTeam({ ...routeFloor, number: 2, level: 10, teamSize: 1, species: [idOf('Raticate')] }, 'hard', rng(1));
  assert.deepEqual(raticate.ivs, { hp: 12, atk: 15, def: 18, satk: 18, sdef: 14, spd: 16 });
});

test('a rival with Fairy attacks, which have no booster item, still always holds an item', () => {
  for (let draw = 0; draw < 1; draw += 0.05) {
    const [sylveon] = foeTeam({ ...gymFloor, number: 40, level: 50, teamSize: 1, species: [idOf('Sylveon')] }, 'hard', always(draw));
    assert.ok(sylveon.moveset?.some((id) => moveData(id)?.type === 'fairy' && alwaysDamages(id)), `${sylveon.moveset}`);
    assert.equal(typeof sylveon.heldItem, 'string', `${draw}`);
  }
});

test('a sharp rival weighs each Pokémon by strength times level', () => {
  const member = (name: string, level: number): RosterEntry => ({ id: name, finalID: idOf(name), baseID: idOf(name), rarity: 'common', shiny: false, level, ivs: sameIvs(31) });
  const route = { kind: 'trainer', room: 'trainer', signature: null } as const;
  assert.deepEqual(foePicks(route, [member('Dragonite', 10), member('Geodude', 30)], 'skynet', always(0.5), 1, []), [1], '300 × 30 beats 600 × 10');
});

test('a sharp rival counts each type\'s best hit against each of yours and fears your best hit, on average over your party', () => {
  const member = (name: string): RosterEntry => ({ id: name, finalID: idOf(name), baseID: idOf(name), rarity: 'common', shiny: false, level: 30, ivs: sameIvs(31) });
  const route = { kind: 'trainer', room: 'trainer', signature: null } as const;
  const lead = (team: string[], party: string[]) => namesOf([member(team[foePicks(route, team.map(member), 'skynet', always(0.5), 1, party.map(idOf))[0]])])[0];
  assert.equal(lead(['Squirtle', 'Bulbasaur'], ['Squirtle', 'Geodude']), 'Bulbasaur', 'Grass hits both, though Poison does not');
  assert.equal(lead(['Squirtle', 'Charmander'], ['Squirtle', 'Scizor']), 'Charmander', 'Scizor\'s Bug and Steel both bounce off Fire');
  assert.equal(lead(['Squirtle', 'Charmander'], ['Squirtle', 'Lapras']), 'Squirtle');
  assert.equal(lead(['Squirtle', 'Gyarados'], ['Charmander', 'Pikachu']), 'Gyarados');
});

test('an easy rival, to whom two Pokémon weigh the same, sends the first on an even roll', () => {
  const member = (name: string): RosterEntry => ({ id: name, finalID: idOf(name), baseID: idOf(name), rarity: 'common', shiny: false, level: 30, ivs: sameIvs(31) });
  const route = { kind: 'trainer', room: 'trainer', signature: null } as const;
  assert.deepEqual(foePicks(route, [member('Pidgey'), member('Rattata')], 'easy', always(0.5), 1, []), [0]);
});

test('a species with many forms is met as often as one with a single form, and never twice in a team', () => {
  const electric = { ...routeFloor, number: 20, level: 60, types: ['electric'], species: [] };
  const met = new Map<number, number>();
  for (let seed = 0; seed < 400; seed++) {
    const [mon] = foeTeam({ ...electric, teamSize: 1 }, 'easy', rng(`odds-${seed}`));
    met.set(dexNumber(mon.finalID), (met.get(dexNumber(mon.finalID)) ?? 0) + 1);
  }
  const average = 400 / met.size;
  const rotom = met.get(479) ?? 0;
  assert.ok(rotom > average / 4 && rotom < average * 2.5, `Rotom ${rotom}, average ${average}`);
  for (let seed = 0; seed < 40; seed++) {
    const team = foeTeam({ ...electric, teamSize: 6 }, 'easy', rng(`team-${seed}`)).map((mon) => distinctSpecies(mon.finalID));
    assert.equal(new Set(team).size, team.length, `${seed}`);
  }
});

test('meeting one form of a species makes all its forms rarer', () => {
  const electric = { ...routeFloor, number: 20, level: 60, types: ['electric'], species: [], teamSize: 1 };
  const rotoms = (metLines: number[]) => Array.from({ length: 600 }, (_, seed) => foeTeam(electric, 'easy', rng(`met-${seed}`), [], metLines)[0]).filter((mon) => dexNumber(mon.finalID) === 479).length;
  assert.ok(rotoms([479]) < rotoms([]) / 2);
  assert.equal(lineOf(speciesInForm(479, 'heat')), 479);
});
