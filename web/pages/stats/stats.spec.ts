import { expect, test } from 'vitest';
import { bestClimbs, climbSummary, firstTowerLevel, matchTrainers, percent, SEARCH_RESULTS, searchable, towerLevels } from './stats.ts';
import { climb, DIRECTORY } from './stats.setup.tsx';

const names = (query: string) => matchTrainers(DIRECTORY, query).map((trainer) => trainer.name);

test('a trainer search ignores case and accents, and lists names that start with the query before names that only contain it', () => {
  expect(searchable('  Ángela ')).toBe('angela');
  expect(names('A')).toEqual(['Ángela', 'Ash', 'Brandon']);
  expect(names('br')).toEqual(['Brandon', 'Brock']);
  expect(names('ROCK')).toEqual(['Brock']);
  expect(names('zz')).toEqual([]);
});

test(`a trainer search lists at most ${SEARCH_RESULTS} trainers`, () => {
  const crowd = Array.from({ length: 12 }, (_, i) => ({ name: `Red ${String(i).padStart(2, '0')}` }));
  expect(matchTrainers(crowd, 'red')).toHaveLength(SEARCH_RESULTS);
  expect(matchTrainers(crowd, 'red')[0].name).toBe('Red 00');
});

test('the tower tabs follow the difficulty order and open on Media when anyone climbed it', () => {
  const records = [climb('ash01', 'Ash', 'hard', 10), climb('misty1', 'Misty', 'easy', 20), climb('brock1', 'Brock', 'mid', 30)];
  expect(towerLevels(records)).toEqual(['easy', 'mid', 'hard']);
  expect(firstTowerLevel(towerLevels(records))).toBe('mid');
  expect(firstTowerLevel(['hard', 'skynet'])).toBe('hard');
  expect(firstTowerLevel([])).toBeUndefined();
});

test("a trainer's best climbs keep the highest score per difficulty, in difficulty order, and only theirs", () => {
  const records = [climb('ash01', 'Ash', 'hard', 900), climb('ash01', 'Ash', 'mid', 300), climb('ash01', 'Ash', 'hard', 1200), climb('misty1', 'Misty', 'easy', 5000)];
  expect(bestClimbs(records, 'ash01').map((record) => [record.difficulty, record.points])).toEqual([
    ['mid', 300],
    ['hard', 1200],
  ]);
  expect(bestClimbs(records, 'nobody')).toEqual([]);
});

test('a climb reads as the tower it finished or the floors it cleared', () => {
  expect(climbSummary({ finished: true, length: 20, cleared: 20 })).toBe('completó 20 pisos');
  expect(climbSummary({ finished: true, length: null, cleared: 80 })).toBe('completó Infinita');
  expect(climbSummary({ finished: false, length: 20, cleared: 1 })).toBe('1 piso superado');
  expect(climbSummary({ finished: false, length: 20, cleared: 4 })).toBe('4 pisos superados');
});

test('a share reads as a rounded percentage, and a missing one as a dash', () => {
  expect(percent(0.666)).toBe('67%');
  expect(percent(0)).toBe('0%');
  expect(percent(null)).toBe('—');
});
