import { createEffect, createMemo, createSignal, onSettled, Show } from 'solid-js';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { ModeGlyph } from '../../../../ui/ModeGlyph.tsx';
import { SeatAvatar } from '../../SeatCard.tsx';
import { TrainerName } from '../../TrainerName.tsx';
import { WinLoss } from '../../../../trainer/WinLoss.tsx';
import { MODE_LABEL } from '../../../../lib/battle.ts';
import { trainerShort } from '../../names.ts';
import { playClass } from '../../../../lib/play-class.ts';
import { me } from '../../../../auth/session.ts';
import type { Challenge, CountdownFrame, CountdownPlayer } from '../battle.ts';

const COUNTDOWN_TICK_MS = 100;
const TICK_ANIMATION_MS = 700;

function MatchPlayer(props: { player: CountdownPlayer; side: number; you: boolean }) {
  return (
    <div class={`match-player side-${props.side}${props.you ? ' is-you' : ''}`}>
      <SeatAvatar seat={props.player} />
      <TrainerName name={props.player.name} class="match-name" avatar={props.player.avatar} />
      <Show when={props.player.partner}>{(partner) => <span class="muted match-partner">{`y ${trainerShort(partner())}`}</span>}</Show>
      <Show when={props.you}>
        <span class="chip match-you">Tú</span>
      </Show>
      <Show when={props.player.ai} fallback={<WinLoss trainer={props.player} />}>
        <span class="chip">
          <Glyph name="robot" /> IA
        </span>
      </Show>
      <Show when={!props.player.ai}>
        <span class="muted small">
          <Glyph name="ball" />
          {` ${props.player.rosterSize} Pokémon · `}
          <Glyph name="sparkle" />
          {` ${props.player.shinies} shiny`}
        </span>
      </Show>
    </div>
  );
}

export const waitingNames = (frame: Pick<CountdownFrame, 'waiting'>): string[] | null => (frame.waiting?.length ? frame.waiting.map(trainerShort) : null);

export function countdownCaption(frame: CountdownFrame): string {
  const waiting = waitingNames(frame);
  if (waiting) return `Esperando a ${waiting.length > 2 ? `${waiting.slice(0, 2).join(', ')} y ${waiting.length - 2} más` : waiting.join(' y ')}…`;
  return frame.tournament ? `Pelea ${frame.tournament.number} de ${frame.tournament.total} · parte en…` : 'La preparación parte en…';
}

function CountdownHeading(props: { frame: CountdownFrame }) {
  const watching = () => props.frame.you === null;
  return (
    <h1>
      <Show when={props.frame.tournament} fallback={watching() ? 'Sala llena' : '¡Rival encontrado!'}>
        {(tour) => (
          <>
            <Glyph name={watching() ? 'eye' : 'swords'} />
            {watching() ? ` Próxima pelea · ${tour().round}` : ` ¡Te toca! · ${tour().round}`}
          </>
        )}
      </Show>
    </h1>
  );
}

export function CountdownView(props: { challenge: Challenge; frame: CountdownFrame }) {
  const previousTitle = document.title;
  const [now, setNow] = createSignal(Date.now());
  let number!: HTMLDivElement;
  const arrival = createMemo(() => {
    const at = Date.now();
    return { at, endsAt: at + props.frame.ms };
  });
  const seconds = createMemo(() => {
    if (waitingNames(props.frame)) return null;
    const { at, endsAt } = arrival();
    return Math.ceil(Math.max(0, endsAt - Math.max(at, now())) / 1000);
  });
  const count = () => {
    const left = seconds();
    if (left === null) return null;
    return left > 0 ? String(left) : '¡Ya!';
  };
  const started = () => seconds() === 0;

  createEffect(
    () => ({ frame: props.frame, left: seconds() }),
    ({ left }) => {
      if (left === null) return;
      document.title = left > 0 ? `${left}… ¡Rival encontrado!` : '¡A pelear!';
      playClass(number, 'tick', TICK_ANIMATION_MS);
    },
  );
  onSettled(() => {
    const timer = setInterval(() => setNow(Date.now()), COUNTDOWN_TICK_MS);
    return () => {
      clearInterval(timer);
      document.title = previousTitle;
    };
  });

  return (
    <section class="card match">
      <CountdownHeading frame={props.frame} />
      <div class="match-late" hidden={props.frame.you !== null || !me() || Boolean(props.frame.tournament)}>
        <p>Llegaste tarde: otro jugador entró primero a esta sala. Puedes quedarte mirando la pelea o buscar otra.</p>
        <a class="btn primary sm" href="/" data-link="">
          Buscar otra sala
        </a>
      </div>
      <div class="row match-chips">
        <span class="chip">
          <ModeGlyph mode={props.challenge.mode} />
          {` ${MODE_LABEL[props.challenge.mode] ?? MODE_LABEL.team}`}
        </span>
      </div>
      <div class="match-vs">
        <MatchPlayer player={props.frame.players[0]} side={0} you={props.frame.you === 0} />
        <div class="match-center">
          <div class="vs-mark">VS</div>
          <div ref={number} class="match-count" aria-live="assertive">
            <Show when={count()} fallback={<Glyph name="hourglass" />}>
              {(text) => <>{text()}</>}
            </Show>
          </div>
        </div>
        <MatchPlayer player={props.frame.players[1]} side={1} you={props.frame.you === 1} />
      </div>
      <p class="match-caption">{started() && !waitingNames(props.frame) ? '¡A pelear!' : countdownCaption(props.frame)}</p>
    </section>
  );
}
