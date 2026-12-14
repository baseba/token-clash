import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { BALL_GROUPS, BALL_VARIANTS, CUSTOM_BALLS, SHOP_ITEMS } from '../../shared/shop.js';
import { customBallColors, recolorColors, recolorPalette, tintColor, variantColors } from '../../scripts/sync-battle-anims.js';
import { BALL_RECOLORS, recolorsOf, toneRgb } from '../../shared/ball-recolors.js';

const ORIGINAL_BALLS = SHOP_ITEMS.filter((item) => item.kind === 'ball' && !item.recolorOf);

const chunk = (type, data) => {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), data])));
  return Buffer.concat([head, Buffer.from(type), data, crc]);
};
const png = (palette) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('PLTE', Buffer.from(palette)), chunk('IEND', Buffer.alloc(0))]);

test('a custom ball only changes the palette slots of its colors, and the PNG stays valid', () => {
  const base = png(Array.from({ length: 8 * 3 }, (_, i) => i));
  const out = recolorPalette(base, [[2, '#0f5c45'], [7, '#ffffff']]);
  const plte = out.subarray(16, 16 + 24);
  assert.deepEqual([...plte.subarray(6, 9)], [0x0f, 0x5c, 0x45]);
  assert.deepEqual([...plte.subarray(21, 24)], [255, 255, 255]);
  assert.deepEqual([...plte.subarray(0, 6)], [0, 1, 2, 3, 4, 5]);
  assert.equal(out.readUInt32BE(16 + 24), crc32(out.subarray(12, 16 + 24)));
});

test('custom balls recolor the top of both frames, and the bottom only when they say so', () => {
  const mint = CUSTOM_BALLS.find((b) => b.key === 'mt');
  assert.deepEqual(customBallColors(mint, 'closed').map(([i]) => i), [2, 4, 5, 6]);
  const gold = CUSTOM_BALLS.find((b) => b.key === 'au');
  assert.deepEqual(customBallColors(gold, 'open').map(([i]) => i), [5, 5, 6, 6, 7, 4]);
});

test('a variant keeps the light and shade of each pixel and only moves the hue of its groups', () => {
  assert.equal(tintColor([0xff, 0x00, 0x00], { hue: 120 }), '#00ff00');
  assert.equal(tintColor([0x80, 0x00, 0x00], { hue: 240 }), '#000080');
  assert.equal(tintColor([0xff, 0x00, 0x00], { sat: 0 }), '#808080');
  const palette = Array.from({ length: 11 }, () => [0x40, 0x9b, 0xf4]);
  const ruby = BALL_VARIANTS.find((v) => v.key === 'ur');
  assert.deepEqual(variantColors(ruby, 'closed', palette).map(([i]) => i), [5, 6, 7, 8]);
  const emerald = BALL_VARIANTS.find((v) => v.key === 'ge');
  assert.deepEqual(variantColors(emerald, 'closed', palette).map(([i]) => i), [2, 3, 4, 6, 7, 8, 9]);
  for (const variant of BALL_VARIANTS) assert.ok(BALL_GROUPS[variant.base], variant.key);
  const gold = BALL_VARIANTS.find((v) => v.key === 'md');
  assert.deepEqual(variantColors(gold, 'open', palette), [[4, '#a8740f'], [6, '#e6b422'], [7, '#fff8e1'], [5, '#c9b98a']]);
});

test('the shop sells at least twice as many balls, windows and frames as at first, each with a unique id', () => {
  const count = (kind) => SHOP_ITEMS.filter((i) => i.kind === kind).length;
  assert.ok(count('ball') >= 10 && count('window') >= 10 && count('frame') >= 10);
  assert.equal(new Set(SHOP_ITEMS.map((i) => i.id)).size, SHOP_ITEMS.length);
  for (const ball of [...CUSTOM_BALLS, ...BALL_VARIANTS]) assert.match(ball.key, /^[a-z]{2}$/);
  assert.ok(count('ball') >= 20);
});

test('every Ball on sale has an opening effect themed on it, as rich as its rarity', async () => {
  const { ballFx, BALL_FX_KEYS } = await import('../../public/ball-fx.js');
  const balls = ORIGINAL_BALLS;
  assert.deepEqual([...BALL_FX_KEYS].sort(), balls.map((ball) => ball.key).sort());
  for (const ball of balls) assert.equal(ballFx(ball.key).rarity, ball.rarity, ball.key);
  assert.ok(ballFx('md').tier > ballFx('gb').tier);
  assert.equal(ballFx('pb'), null, 'the free Poké Ball keeps the PokeRogue sparkles');
});

test('every Ball has its own signature effect, and rarer Balls stack more of them', async () => {
  const { ballFx, ballFxNote, SIGNATURE_LABELS } = await import('../../public/ball-fx.js');
  const { SIGNATURE_KINDS } = await import('../../public/ball-burst.js');
  assert.deepEqual(Object.keys(SIGNATURE_LABELS).sort(), [...SIGNATURE_KINDS].sort());
  const balls = ORIGINAL_BALLS;
  for (const ball of balls) {
    const { signature } = ballFx(ball.key);
    assert.ok(signature.length, ball.key);
    for (const name of signature) assert.ok(SIGNATURE_KINDS.includes(name), `${ball.key}: ${name}`);
  }
  const fewest = (rarity) => Math.min(...balls.filter((ball) => ball.rarity === rarity).map((ball) => ballFx(ball.key).signature.length));
  assert.ok(fewest('legendary') >= 2);
  assert.ok(fewest('mythic') >= 3);
  assert.equal(ballFxNote('el'), 'Rayos eléctricos.');
  const combos = balls.map((ball) => ballFx(ball.key).signature.join('+'));
  assert.equal(new Set(combos).size, combos.length, 'no two Balls share the same effects');
  assert.equal(ballFxNote('au'), 'Una lluvia de monedas que rebotan y una lluvia de oro y destellos.');
  const owners = {};
  for (const ball of balls) for (const name of ballFx(ball.key).signature) (owners[name] ??= []).push(ball.rarity);
  for (const [name, rarities] of Object.entries(owners)) assert.equal(new Set(rarities).size, rarities.length, `${name} only repeats as an upgrade to a rarer Ball`);
  assert.equal(ballFxNote('pb'), '');
});

test('every Ball on sale sounds like its theme, with sounds PokeRogue has upstream', async () => {
  const { readFileSync } = await import('node:fs');
  const { ballSounds } = await import('../../public/ball-fx.js');
  const { moveSounds } = JSON.parse(readFileSync(new URL('../../public/upstream/pokerogue.json', import.meta.url), 'utf8'));
  for (const ball of ORIGINAL_BALLS) {
    const sounds = ballSounds(ball.key);
    assert.ok(sounds.length, ball.key);
    for (const { sound } of sounds) if (!sound.startsWith('synth:')) assert.equal(typeof moveSounds[sound], 'string', `${ball.key}: ${sound}`);
  }
  assert.ok(ballSounds('md').length > ballSounds('gb').length, 'the mythic Ball sounds richer');
  assert.deepEqual(ballSounds('pb'), []);
});

test('the AI throws a random Ball, in any of its colors: the free one or a common, never rarer', async () => {
  const { aiBallFor, AI_BALLS, DEFAULT_BALL } = await import('../../shared/shop.js');
  assert.ok(AI_BALLS.includes(DEFAULT_BALL));
  assert.ok(AI_BALLS.includes('pb-bonguri-azul') && AI_BALLS.includes('gb-hisui') && AI_BALLS.includes('mt-matcha'));
  const rarity = Object.fromEntries(SHOP_ITEMS.filter((item) => item.kind === 'ball').map((item) => [item.key, item.rarity]));
  for (const ball of AI_BALLS.filter((key) => key !== DEFAULT_BALL)) assert.ok(['free', 'common'].includes(rarity[ball]), ball);
  for (const [key, tier] of Object.entries(rarity)) if (['free', 'common'].includes(tier)) assert.ok(AI_BALLS.includes(key), `${key} is in the AI rotation`);
  assert.equal(aiBallFor(0), AI_BALLS[0]);
  assert.equal(aiBallFor(0.9999), AI_BALLS.at(-1));
  assert.equal(new Set(Array.from({ length: 200 }, (_, i) => aiBallFor(i / 200))).size, AI_BALLS.length);
});

test('a recolor costs much less than anything else of its rarity', async () => {
  const { RARITIES, RECOLOR_PRICES } = await import('../../shared/shop.js');
  const recolors = SHOP_ITEMS.filter((item) => item.kind === 'trainer' && item.requires);
  assert.ok(recolors.length);
  for (const recolor of recolors) {
    assert.equal(recolor.price, RECOLOR_PRICES[recolor.rarity], recolor.id);
    assert.ok(recolor.price <= RARITIES[recolor.rarity].price / 4, recolor.id);
  }
});

test('every Ball, the Poké Ball included, comes with at least two recolors of its own rarity, three for a mythic, each with a unique key', () => {
  for (const ball of [{ key: 'pb' }, ...ORIGINAL_BALLS]) assert.ok(recolorsOf(ball.key).length >= 2, ball.key);
  for (const ball of ORIGINAL_BALLS.filter(({ rarity }) => rarity === 'mythic')) assert.ok(recolorsOf(ball.key).length >= 3, ball.key);
  for (const { key, base } of BALL_RECOLORS) {
    const item = SHOP_ITEMS.find((i) => i.id === `ball:${key}`);
    assert.equal(item.recolorOf, base);
    assert.equal(item.rarity, base === 'pb' ? 'free' : ORIGINAL_BALLS.find((b) => b.key === base).rarity, key);
  }
  assert.equal(new Set(BALL_RECOLORS.map((r) => r.key)).size, BALL_RECOLORS.length);
});

test('a recolor tone leaves grays, black and white alone and keeps the hue distance between the colors of the Ball', () => {
  const zafiro = { hue: 228 };
  assert.deepEqual(toneRgb([0x94, 0x94, 0x94], zafiro, 0), [0x94, 0x94, 0x94]);
  assert.deepEqual(toneRgb([255, 255, 255], zafiro, 0), [255, 255, 255]);
  assert.deepEqual(toneRgb([255, 0, 0], { hue: 120 }, 0), [0, 255, 0]);
  assert.deepEqual(toneRgb([0, 0, 255], { hue: 120 }, 0), [255, 0, 0]);
  assert.deepEqual(toneRgb([0, 0, 255], { hue: 120, uniform: true }, 0), [0, 255, 0]);
  assert.deepEqual(toneRgb([255, 0, 0], { sat: 0 }, 0), [128, 128, 128]);
  assert.deepEqual(toneRgb([2, 12, 5], { hue: 0 }, 135), [12, 2, 2], 'the near-black shade of the Matrix rain is toned too');
});

test('a recolor Ball opens with the effect of its original, toned like its sprite', async () => {
  const { ballFx, ballSounds, ballTone } = await import('../../public/ball-fx.js');
  for (const { key, base } of BALL_RECOLORS.filter((r) => r.base !== 'pb')) {
    assert.deepEqual(ballFx(key).signature, ballFx(base).signature, key);
    assert.deepEqual(ballSounds(key), ballSounds(base), key);
    assert.deepEqual(ballFx(key).tone, ballTone(key), key);
  }
  assert.equal(ballFx('pb-bonguri-azul'), null, 'the Poké Ball recolors keep the PokeRogue sparkles, recolored');
  const palette = [[0, 0, 0], [0x94, 0x94, 0x94], [0xd5, 0x29, 0x29], [255, 255, 255]];
  assert.deepEqual(recolorColors(ballTone('pb-bonguri-azul'), palette).map(([index]) => index), [2]);
});
