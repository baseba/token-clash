import { createMemo, createSignal } from 'solid-js';
import { creature, upstream } from '../served.ts';
import { measureSprite, spriteSize, type SpriteSize } from '../lib/sprites.ts';
import type { SpriteView } from '../lib/mon.ts';

const fallBackToRaw = (img: HTMLImageElement) => {
  const fallback = upstream.rawFallback(img.src);
  if (fallback) img.src = fallback;
};

export function Sprite(props: { mon: SpriteView; back?: boolean; eager?: boolean }) {
  const src = createMemo(() => creature.spriteURL(props.mon, { back: props.back }));
  const [measured, setMeasured] = createSignal<{ src: string; size: SpriteSize }>();
  const size = () => {
    const loaded = measured();
    return loaded && loaded.src === src() ? loaded.size : spriteSize(src());
  };
  return (
    <div class={creature.creatureClass(props.mon)}>
      <img
        class={size()?.native ? 'native' : undefined}
        style={size()?.native ? { width: size()!.width, height: size()!.height } : undefined}
        src={src()}
        alt=""
        draggable="false"
        fetchpriority={props.eager ? 'high' : undefined}
        loading={props.eager ? undefined : 'lazy'}
        onLoad={(event) => setMeasured({ src: src(), size: measureSprite(event.currentTarget) })}
        onError={(event) => fallBackToRaw(event.currentTarget)}
      />
    </div>
  );
}
