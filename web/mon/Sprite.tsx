import { createMemo, createSignal, onSettled } from 'solid-js';
import { creature } from '../served.ts';
import { fallBackToRaw, measureSprite, spriteSize, type SpriteSize } from './sprites.ts';
import type { SpriteView } from '../api/mon.ts';
import { spritesReady } from '../state/sprites.ts';

export function Sprite(props: { mon: SpriteView; back?: boolean; eager?: boolean; fit?: boolean }) {
  const src = createMemo(() => (spritesReady() ? creature.spriteURL(props.mon, { back: props.back }) : ''));
  const [measured, setMeasured] = createSignal<{ src: string; size: SpriteSize }>();
  const [inSpot, setInSpot] = createSignal(false);
  let img!: HTMLImageElement;
  onSettled(() => {
    if (img.closest('.spot')) setInSpot(true);
  });
  const fits = () => props.fit !== false && !inSpot();
  const size = () => {
    if (!fits()) return undefined;
    const loaded = measured();
    return loaded && loaded.src === src() ? loaded.size : spriteSize(src());
  };
  const nativeBox = () => {
    const shown = size();
    return shown?.native ? { width: shown.width, height: shown.height } : undefined;
  };
  const boxClass = () => (spritesReady(), creature.creatureClass(props.mon));
  return (
    <div class={boxClass()}>
      <img
        ref={img}
        class={nativeBox() ? 'native' : undefined}
        style={nativeBox()}
        src={src()}
        alt=""
        crossorigin="anonymous"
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
