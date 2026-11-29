import { createEffect, For, Show } from 'solid-js';
import { AvatarPic } from '../../components/AvatarPic.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { confettiOn } from '../../components/room/confetti.ts';
import { PlayerPill } from '../../components/room/PlayerPill.tsx';
import { TrainerName } from '../../components/room/TrainerName.tsx';
import { overworld } from '../../served.ts';
import type { BattleSide, Position } from './battle.ts';
import type { ResultView } from './result.ts';

export function VsSplash(props: { sides: [BattleSide, BattleSide] }) {
  const Who = (who: { side: BattleSide; position: Position }) => (
    <div class={`vs-who ${who.position}`}>
      <AvatarPic avatar={who.side.avatar} size="xl" frame={who.side.frame} />
      <TrainerName name={who.side.name} avatar={who.side.avatar} />
    </div>
  );
  return (
    <div class="vs-splash">
      <Who side={props.sides[0]} position="me" />
      <span>VS</span>
      <Who side={props.sides[1]} position="foe" />
    </div>
  );
}

export function ResultOverlay(props: { result: ResultView; pos: (side: number) => Position; isYou: (side: number) => boolean; onDismiss: () => void }) {
  let overlay!: HTMLDivElement;
  createEffect(
    () => props.result.kind,
    (kind) => {
      if (kind === 'win' || kind === 'watch') confettiOn(overlay);
    },
  );
  return (
    <div ref={overlay} class={`result ${props.result.kind}`} onClick={() => props.onDismiss()}>
      <div class="result-card">
        <span class="result-icon">
          <Glyph name={props.result.icon} />
        </span>
        <h2>{props.result.title}</h2>
        <Show when={props.result.winner !== null}>
          <div class="result-duel">
            <For each={[0, 1]}>
              {(side) => (
                <span class={`result-side ${side === props.result.winner ? 'won' : 'lost'}`}>
                  <Show when={side === props.result.winner}>
                    <Glyph name="crown" />{' '}
                  </Show>
                  <PlayerPill side={props.result.sides[side]} by={props.pos(side)} you={props.isYou(side)} />
                </span>
              )}
            </For>
          </div>
        </Show>
        <p>{props.result.sub}</p>
        <Show when={props.result.quote}>
          {(quote) => (
            <div class="result-say">
              {overworld.overworldSprite(quote().avatar, { facing: 'down', scale: 1, cls: 'tw-say-mini' })}
              <p>{quote().text}</p>
            </div>
          )}
        </Show>
        <small>{props.result.footnote}</small>
      </div>
    </div>
  );
}
