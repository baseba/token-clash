import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { Glyph } from '../../ui/Glyph.tsx';
import { Sprite } from '../../mon/Sprite.tsx';
import { backgrounds, ballFx, fx } from '../../served.ts';
import { music } from '../../state/audio.ts';
import { wait } from '../../lib/motion.ts';
import { useProfileShop } from './profile.ts';
import { ballIcon, ShopAction } from './ShopCards.tsx';
import { ballPreviewNote, ballVersions, editionName, isEquipped, itemLabel, rarityLabel, shownBall, type ShopItem } from './shop.ts';

const ARENA_WIDTH = 320;
const BETWEEN_THROWS_MS = 450;
const SIDES = ['foe', 'me'] as const;

export function BallPreview(props: { item: ShopItem; picked?: string }) {
  const profile = useProfileShop();
  const versions = () => ballVersions(profile.context(), props.item);
  const [picked, setPicked] = createSignal(props.picked ?? shownBall(profile.context(), props.item).key);
  const version = () => versions().find((item) => item.key === picked()) ?? props.item;
  const ball = () => version().key ?? 'pb';
  const scene = createMemo(() => backgrounds.sceneFor(`shop-${props.item.key}`));
  const [running, setRunning] = createSignal(false);
  let arena!: HTMLDivElement;
  let field!: HTMLDivElement;
  let effects: ReturnType<typeof fx.createFx> | undefined;
  const spots: Record<(typeof SIDES)[number], HTMLDivElement | undefined> = { foe: undefined, me: undefined };
  let replay: () => void = () => undefined;
  createEffect(
    () => ball(),
    (key) => {
      let closed = false;
      let throwing = false;
      const stopped = new AbortController();
      const scale = () => arena.style.setProperty('--s', String(arena.clientWidth / ARENA_WIDTH));
      const fit = new ResizeObserver(scale);
      fit.observe(arena);
      const stage = (effects ??= fx.createFx(arena, field));
      stage.warmBalls([key]);
      music.preloadCues(ballFx.ballSounds(key));
      const run = async () => {
        if (throwing || closed) return;
        throwing = true;
        setRunning(true);
        for (const side of SIDES) {
          const spot = spots[side];
          if (closed || !spot) break;
          spot.classList.add('incoming');
          music.sfx('throw');
          await stage.sendOut(
            spot,
            side === 'me',
            () => {
              if (closed) return;
              music.sfx('switch');
              music.cues(ballFx.ballSounds(key));
              spot.classList.remove('incoming');
            },
            key,
          );
          await wait(BETWEEN_THROWS_MS, stopped.signal);
        }
        throwing = false;
        if (!closed) setRunning(false);
      };
      replay = run;
      scale();
      let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => void run())));
      return () => {
        closed = true;
        stopped.abort();
        cancelAnimationFrame(frame);
        fit.disconnect();
        music.stopCues();
      };
    },
  );
  const padStyle = () => ({ '--pad-me-fill': scene().me[0], '--pad-me-rim': scene().me[1], '--pad-foe-fill': scene().foe[0], '--pad-foe-rim': scene().foe[1] });
  return (
    <div class="confirm-body ball-preview">
      <button class="info-close" type="button" aria-label="Cerrar" onClick={() => profile.close()}>
        ×
      </button>
      <header class="ball-preview-head">
        <span class="ball-preview-icon">
          <img src={ballIcon(ball())} alt="" draggable="false" />
        </span>
        <div>
          <h2>{itemLabel(version())}</h2>
          <span class={`chip rarity-chip${props.item.rarity ? ` rarity-${props.item.rarity}` : ''}`}>{props.item.rarity ? rarityLabel(props.item.rarity) : 'Gratis'}</span>
        </div>
      </header>
      <div class="shop-stage">
        <div ref={arena} class="arena shop-arena" style={padStyle()}>
          <div ref={field} class="battle-field">
            <img class="arena-bg" src={scene().image} alt="" draggable="false" />
            <div class="battle-pad foe" aria-hidden="true" />
            <div class="battle-pad me" aria-hidden="true" />
            <div ref={(spot) => (spots.foe = spot)} class="spot foe">
              <Sprite mon={{ sprite: '133', shiny: false }} eager />
            </div>
            <div ref={(spot) => (spots.me = spot)} class="spot me">
              <Sprite mon={{ sprite: '25', shiny: false }} back eager />
            </div>
          </div>
        </div>
      </div>
      <Show when={versions().length > 1}>
        <div class="ball-versions" role="group" aria-label="Colores">
          <For each={versions()}>
            {(item) => (
              <button type="button" class={`ball-version${isEquipped(profile.context(), item) ? ' is-equipped' : ''}`} aria-pressed={item.key === ball() ? 'true' : 'false'} onClick={() => setPicked(item.key)}>
                <img src={ballIcon(item.key ?? 'pb')} alt="" draggable="false" />
                <small>{editionName(item)}</small>
              </button>
            )}
          </For>
        </div>
      </Show>
      <p class="ball-preview-note">
        <Glyph name="sparkle" />
        {` ${ballPreviewNote(props.item)}`}
      </p>
      <div class="row confirm-actions">
        <button class="btn" type="button" disabled={running()} onClick={() => replay()}>
          <Glyph name="repeat" /> Repetir
        </button>
        <ShopAction item={version().owned ? version() : props.item} />
      </div>
    </div>
  );
}
