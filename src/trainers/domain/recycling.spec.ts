import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recycledTokens, recycleReward, RECYCLE_TOKENS, SHINY_RECYCLE_MULTIPLIER } from './recycling.js';
import { Trainer } from './trainer.js';
import { parseSave } from './save-file.js';
import { shopItem } from '../../catalog/domain/shop.js';
import { DomainError } from '../../shared/domain/errors.js';

const duplicate = (id: string, rarity: 'common' | 'uncommon' | 'rare' | 'legendary' = 'common', shiny = false) => ({ id, finalID: 25, rarity, shiny, level: 50 });

const withDuplicates = (...duplicates: ReturnType<typeof duplicate>[]) => {
  const trainer = Trainer.register({ id: 't1', name: 'Ana', tokenHash: 'h', passwordHash: 'p', at: 0 });
  trainer.importSave({ roster: [], duplicates, totalTokens: 1_000_000_000 }, 1);
  return trainer;
};

test('a rarer repeat gives more tokens, and a shiny gives the triple', () => {
  assert.ok(RECYCLE_TOKENS.common < RECYCLE_TOKENS.uncommon && RECYCLE_TOKENS.uncommon < RECYCLE_TOKENS.rare && RECYCLE_TOKENS.rare < RECYCLE_TOKENS.legendary);
  assert.equal(recycleReward({ rarity: 'rare', shiny: false }), RECYCLE_TOKENS.rare);
  assert.equal(recycleReward({ rarity: 'rare', shiny: true }), RECYCLE_TOKENS.rare * SHINY_RECYCLE_MULTIPLIER);
  assert.equal(recycledTokens([{ id: 'a', finalID: 1, rarity: 'common', shiny: false, tokens: 5, at: 0 }, { id: 'b', finalID: 1, rarity: 'common', shiny: false, tokens: 7, at: 0 }]), 12);
});

test('recycling a repeat adds its tokens to the balance and logs it', () => {
  const trainer = withDuplicates(duplicate('a', 'legendary'), duplicate('b'));
  const before = trainer.balance;
  const record = trainer.recycle('a', 10);
  assert.deepEqual({ id: record.id, tokens: record.tokens, at: record.at }, { id: 'a', tokens: RECYCLE_TOKENS.legendary, at: 10 });
  assert.equal(trainer.balance, before + RECYCLE_TOKENS.legendary);
  assert.deepEqual(trainer.recyclable.map((d) => d.id), ['b']);
});

test('a repeat goes through the shredder only once, even after importing the save again', () => {
  const trainer = withDuplicates(duplicate('a'));
  trainer.recycle('a', 10);
  assert.throws(() => trainer.recycle('a', 11), DomainError);
  trainer.importSave({ roster: [], duplicates: [duplicate('a'), duplicate('c')], totalTokens: 1_000_000_000 }, 12);
  assert.deepEqual(trainer.recyclable.map((d) => d.id), ['c']);
  assert.throws(() => trainer.recycle('a', 13), DomainError);
});

test('only repeats of the last save can be recycled', () => {
  const trainer = withDuplicates(duplicate('a'));
  assert.throws(() => trainer.recycle('kept-in-roster', 10), DomainError);
});

test('what was recycled at the old rate is topped up to the current one, once', () => {
  const trainer = withDuplicates(duplicate('a', 'rare'), duplicate('b'));
  trainer.recycle('a', 10);
  trainer.recycle('b', 11);
  trainer.recycled = trainer.recycled!.map((record) => ({ ...record, tokens: record.tokens / 2 }));
  const before = trainer.balance;
  assert.equal(trainer.topUpRecycled(), (RECYCLE_TOKENS.rare + RECYCLE_TOKENS.common) / 2);
  assert.equal(trainer.balance, before + (RECYCLE_TOKENS.rare + RECYCLE_TOKENS.common) / 2);
  assert.equal(trainer.topUpRecycled(), 0);
});

const arceus = (id: string, form: string, caughtAt: string) => ({ id, baseID: 493, finalID: 493, chainOrder: [493], rarity: 'legendary', isShiny: false, form, caughtAt });
const FIRE = 'aaaaaaaa-0000-4000-8000-000000000001';
const WATER = 'aaaaaaaa-0000-4000-8000-000000000002';
const SECOND_WATER = 'aaaaaaaa-0000-4000-8000-000000000003';
const variantsSave = parseSave(JSON.stringify({
  dex: [arceus(FIRE, 'fire', '2026-01-01T00:00:00Z'), arceus(WATER, 'water', '2026-02-01T00:00:00Z'), arceus(SECOND_WATER, 'water', '2026-03-01T00:00:00Z')],
  usedSinceInstall: 1_000_000_000,
}));

test('a recycled Pokémon that turns out to be another variant comes back and its tokens leave the balance, once', () => {
  const trainer = withDuplicates(duplicate(WATER, 'legendary'), duplicate(SECOND_WATER, 'legendary'));
  const before = trainer.balance;
  trainer.recycle(WATER, 10);
  trainer.recycle(SECOND_WATER, 11);
  for (const at of [12, 13]) {
    trainer.importSave(variantsSave, at);
    assert.deepEqual(trainer.roster.map((entry) => entry.id).sort(), [FIRE, WATER]);
    assert.deepEqual(trainer.recycled!.map((record) => record.id), [SECOND_WATER], 'a true repeat stays recycled');
    assert.equal(trainer.balance, before + RECYCLE_TOKENS.legendary);
    assert.deepEqual(trainer.recyclable, []);
  }
});

test('tokens already spent on a recycled Pokémon that came back are owed, and what was bought stays', () => {
  const trainer = withDuplicates(duplicate(WATER, 'legendary'));
  const { price } = shopItem('ball:gb')!;
  trainer.shopBaseline = trainer.totalTokens;
  trainer.recycle(WATER, 10);
  trainer.shopSpent = RECYCLE_TOKENS.legendary - price;
  trainer.buy('ball:gb');
  trainer.importSave(variantsSave, 11);
  assert.equal(trainer.balance, 0);
  assert.ok(trainer.owns('ball:gb'));
  trainer.importSave({ ...variantsSave, totalTokens: variantsSave.totalTokens + RECYCLE_TOKENS.legendary + 5 }, 12);
  assert.equal(trainer.balance, 5);
});
