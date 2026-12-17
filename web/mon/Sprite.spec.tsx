import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { creature, upstream } from '../served.ts';
import { loadSprites, spritesReady } from '../state/sprites.ts';
import { Sprite } from './Sprite.tsx';

const PIKACHU = { sprite: '25', shiny: false, rarity: 'common' as const };
let manifestsArrived!: () => void;
const manifestsArrive = new Promise<void>((resolve) => (manifestsArrived = resolve));

beforeAll(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      await manifestsArrive;
      return new Response(JSON.stringify(url.startsWith('/animated/') ? { sprites: { 6: ['charizard-front.png', 'charizard-front-shiny.png', 'charizard-back.png', 'charizard-back-shiny.png'] } } : { 'sprites/pokemon/': { 25: ['25.png', 'shiny/25.png', 'back/25.png', 'back/shiny/25.png'] } }));
    }),
  );
});
afterAll(() => vi.unstubAllGlobals());
afterEach(cleanup);

const imageOf = (view: { container: HTMLElement }) => view.container.querySelector<HTMLImageElement>('.creature > img')!;

test('a sprite drawn before the manifests arrive has no image, and gets its pinned image and animated class as soon as they load, once for every caller', async () => {
  const view = render(() => <Sprite mon={PIKACHU} />);
  const animatedView = render(() => <Sprite mon={{ sprite: '6', shiny: false }} />);
  expect(spritesReady()).toBe(false);
  expect(imageOf(view).getAttribute('src')).toBe('');
  expect(animatedView.container.firstElementChild!.className).toBe('creature');
  const loads = [loadSprites(), loadSprites()];
  manifestsArrived();
  await Promise.all(loads);
  flush();
  expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url).split('?')[0])).toEqual(['/upstream/sprites.json', '/animated/index.json']);
  expect(spritesReady()).toBe(true);
  expect(imageOf(view).getAttribute('src')).toMatch(/\/sprites\/pokemon\/25\.png$/);
  expect(animatedView.container.firstElementChild!.className).toBe('creature animated');
});

test('a sprite is the creature box of the legacy markup, with the pinned upstream image loaded lazily', () => {
  const view = render(() => <Sprite mon={PIKACHU} />);
  const box = view.container.firstElementChild!;
  expect(box.tagName).toBe('DIV');
  expect(box.className).toBe('creature');
  expect(imageOf(view).getAttribute('src')).toBe(creature.spriteURL(PIKACHU));
  expect(imageOf(view).getAttribute('src')).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/gh\/PokeAPI\/sprites@[0-9a-f]{40}\/sprites\/pokemon\/25\.png$/);
  expect(imageOf(view).getAttribute('alt')).toBe('');
  expect(imageOf(view).getAttribute('draggable')).toBe('false');
  expect(imageOf(view).getAttribute('loading')).toBe('lazy');
  expect(imageOf(view).hasAttribute('fetchpriority')).toBe(false);
});

test('the box carries the same classes as creatureHTML: shiny, legendary, floating or animated', () => {
  const classOf = (mon: Parameters<typeof creature.creatureHTML>[0]) => render(() => <Sprite mon={mon} />).container.firstElementChild!.className;
  expect(classOf({ ...PIKACHU, shiny: true, rarity: 'legendary', floats: true })).toBe('creature is-shiny legendary floats');
  expect(classOf({ sprite: '6', shiny: false, floats: true })).toBe('creature animated');
  for (const mon of [{ ...PIKACHU, shiny: true }, { sprite: '6', shiny: true }]) {
    const expected = new DOMParser().parseFromString(creature.creatureHTML(mon), 'text/html').body.firstElementChild!.className;
    expect(classOf(mon)).toBe(expected);
  }
});

test('the back and shiny variants and an eager sprite pick their image and priority', () => {
  const view = render(() => <Sprite mon={{ ...PIKACHU, shiny: true }} back eager />);
  expect(imageOf(view).getAttribute('src')).toMatch(/\/sprites\/pokemon\/back\/shiny\/25\.png$/);
  expect(imageOf(view).getAttribute('fetchpriority')).toBe('high');
  expect(imageOf(view).hasAttribute('loading')).toBe(false);
});

test('an image jsDelivr fails to serve falls back to the same file on GitHub raw, once, through the listener the page installs', () => {
  upstream.fallBackToRaw(document);
  const view = render(() => <Sprite mon={PIKACHU} />);
  const img = imageOf(view);
  const pinned = img.src;
  img.dispatchEvent(new Event('error'));
  expect(img.src).toBe(upstream.rawFallback(pinned));
  img.dispatchEvent(new Event('error'));
  expect(img.src).toBe(upstream.rawFallback(pinned));
});

test('a sprite larger than the canvas is scaled on load, and the next sprite with that image starts at that size', () => {
  const first = render(() => <Sprite mon={{ sprite: '6', shiny: false }} />);
  const img = imageOf(first);
  Object.defineProperty(img, 'naturalWidth', { value: 192 });
  Object.defineProperty(img, 'naturalHeight', { value: 144 });
  img.dispatchEvent(new Event('load'));
  flush();
  expect(img.classList.contains('native')).toBe(true);
  expect([img.style.width, img.style.height]).toEqual(['200%', '150%']);
  const second = imageOf(render(() => <Sprite mon={{ sprite: '6', shiny: false }} />));
  expect(second.classList.contains('native')).toBe(true);
  expect(second.style.width).toBe('200%');
});

test('a sprite with fit disabled or inside .spot never applies inline percentage sizing', () => {
  const optedOut = imageOf(render(() => <Sprite mon={{ sprite: '6', shiny: false }} fit={false} />));
  Object.defineProperty(optedOut, 'naturalWidth', { value: 192 });
  Object.defineProperty(optedOut, 'naturalHeight', { value: 144 });
  optedOut.dispatchEvent(new Event('load'));
  flush();
  expect(optedOut.classList.contains('native')).toBe(false);
  expect([optedOut.style.width, optedOut.style.height]).toEqual(['', '']);

  const insideSpot = render(() => (
    <div class="spot">
      <Sprite mon={{ sprite: '6', shiny: false }} />
    </div>
  ));
  flush();
  const spotImg = imageOf(insideSpot);
  Object.defineProperty(spotImg, 'naturalWidth', { value: 192 });
  Object.defineProperty(spotImg, 'naturalHeight', { value: 144 });
  spotImg.dispatchEvent(new Event('load'));
  flush();
  expect(spotImg.classList.contains('native')).toBe(false);
  expect([spotImg.style.width, spotImg.style.height]).toEqual(['', '']);
});
