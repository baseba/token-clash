import { wait } from '../lib/motion.ts';

export const SPRITE_CANVAS = 96;
const LONGEST_WAIT_MS = 500;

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


export async function spriteReady(src: string): Promise<void> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  const decoded = image.decode().then(() => measureSprite(image));
  await Promise.race([Promise.allSettled([decoded]), wait(LONGEST_WAIT_MS)]);
}
