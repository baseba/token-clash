import { createEffect, createMemo, createSignal } from 'solid-js';
import { creature, upstream } from '../served.ts';
import { measureSprite, spriteSize, type SpriteSize } from '../lib/sprites.ts';
import type { SpriteView } from '../lib/mon.ts';
import { spritesReady } from '../state/sprites.ts';

const fallBackToRaw = (img: HTMLImageElement) => {
  const fallback = upstream.rawFallback(img.src);
  if (fallback) img.src = fallback;
};

export function Sprite(props: { mon: SpriteView; back?: boolean; eager?: boolean; fit?: boolean }) {
  const src = createMemo(() => (spritesReady() ? creature.spriteURL(props.mon, { back: props.back }) : ''));
  const [measured, setMeasured] = createSignal<{ src: string; size: SpriteSize }>();
  const [inSpot, setInSpot] = createSignal(false);
  let img!: HTMLImageElement;
  createEffect(
    () => undefined,
    () => {
      if (img.closest('.spot')) setInSpot(true);
    },
  );
  const fits = () => props.fit !== false && !inSpot();
  const size = () => {
    if (!fits()) return undefined;
    const loaded = measured();
    return loaded && loaded.src === src() ? loaded.size : spriteSize(src());
  };
  const boxClass = () => (spritesReady(), creature.creatureClass(props.mon));
  return (
    <div class={boxClass()}>
      <img
        ref={img}
        class={size()?.native ? 'native' : undefined}
        style={size()?.native ? { width: size()!.width, height: size()!.height } : undefined}
        src={src()}
        alt=""
        draggable="false"
        fetchpriority={props.eager ? 'high' : undefined}
        loading={props.eager ? undefined : 'lazy'}
        onLoad={(event) => {
          if (!fits() || event.currentTarget.closest('.spot')) return;
          setMeasured({ src: src(), size: measureSprite(event.currentTarget) });
        }}
        onError={(event) => fallBackToRaw(event.currentTarget)}
      />
    </div>
  );
}
