import { upstream } from '../served.ts';

export const SPRITE_CANVAS = 96;

export interface SpriteSize {
  native: boolean;
  width: string;
  height: string;
}

const spriteSizes = new Map<string, SpriteSize>();

export const spriteSize = (src: string): SpriteSize | undefined => spriteSizes.get(src);

export function measureSprite(img: HTMLImageElement): SpriteSize {
  const native = img.naturalWidth !== SPRITE_CANVAS || img.naturalHeight !== SPRITE_CANVAS;
  const size = {
    native,
    width: native ? `${(img.naturalWidth / SPRITE_CANVAS) * 100}%` : '',
    height: native ? `${(img.naturalHeight / SPRITE_CANVAS) * 100}%` : '',
  };
  spriteSizes.set(img.getAttribute('src') ?? '', size);
  return size;
}

export function fallBackToRaw(img: HTMLImageElement): void {
  const fallback = upstream.rawFallback(img.src);
  if (fallback) img.src = fallback;
}
