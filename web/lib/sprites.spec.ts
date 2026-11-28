import { expect, test } from 'vitest';
import { measureSprite, SPRITE_CANVAS, spriteSize } from './sprites.ts';

function loadedImage(src: string, width: number, height: number) {
  const img = document.createElement('img');
  img.setAttribute('src', src);
  Object.defineProperty(img, 'naturalWidth', { value: width });
  Object.defineProperty(img, 'naturalHeight', { value: height });
  return img;
}

test('a sprite drawn on the 96 px canvas keeps the size the stylesheet gives it', () => {
  expect(measureSprite(loadedImage('/canvas.png', SPRITE_CANVAS, SPRITE_CANVAS))).toEqual({ native: false, width: '', height: '' });
});

test('a sprite of another size is scaled against the 96 px canvas, and the size is remembered by its address', () => {
  expect(spriteSize('/big.gif')).toBeUndefined();
  const size = measureSprite(loadedImage('/big.gif', 144, 120));
  expect(size).toEqual({ native: true, width: '150%', height: '125%' });
  expect(spriteSize('/big.gif')).toEqual(size);
});
