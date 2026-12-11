import { createEffect, For, Show } from 'solid-js';
import { AvatarPic } from '../../../../trainer/AvatarPic.tsx';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { confettiOn } from '../../confetti.ts';
import { PlayerPill } from '../../PlayerPill.tsx';
import { TrainerName } from '../../TrainerName.tsx';
import { overworld } from '../../../../served.ts';
import type { BattleSide, Half } from '../battle.ts';
import type { ResultView } from './engine/result.ts';

export function VsSplash(props: { sides: [BattleSide, BattleSide]; pairs: [string, string] | null }) {
  const Who = (who: { side: BattleSide; half: Half; pair: string | null }) => (
    <div class={`vs-who ${who.half}`}>
      <AvatarPic avatar={who.side.avatar} size="xl" frame={who.side.frame} />
      <Show when={who.pair} fallback={<TrainerName name={who.side.name} avatar={who.side.avatar} />}>
        {(pair) => <b class="vs-pair">{pair()}</b>}
      </Show>
    </div>
  );
  return (
    <div class="vs-splash">
      <Who side={props.sides[0]} half="me" pair={props.pairs?.[0] ?? null} />
      <span>VS</span>
      <Who side={props.sides[1]} half="foe" pair={props.pairs?.[1] ?? null} />
    </div>
  );
}

export function ResultOverlay(props: { result: ResultView; half: (side: number) => Half; isYou: (side: number) => boolean; onDismiss: () => void }) {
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
                  <Show when={props.result.pairs?.[side]} fallback={<PlayerPill side={props.result.sides[side]} by={props.half(side)} you={props.isYou(side)} />}>
                    {(pair) => <b class="result-pair">{pair()}</b>}
                  </Show>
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
