import { createSignal, Match, onSettled, Show, Switch } from 'solid-js';
import { Glyph } from '../../../ui/Glyph.tsx';
import { confettiOn } from '../confetti.ts';
import type { TournamentBoard } from './board.ts';
import type { TournamentAction } from './TournamentLobby.tsx';
import { trainerShort } from '../names.ts';
import { DRAW_LABEL_WINDOW_MS, entryName, entryOf, isDrawing, playsIn, secondsLeft, skippableBy, type Tournament, type TournamentMatch } from './tournament.ts';

function ChampionCard(props: { board: TournamentBoard; tournament: Tournament }) {
  let card!: HTMLElement;
  onSettled(() => {
    if (props.board.takeConfetti()) confettiOn(card);
  });
  return (
    <section ref={card} class="card tour-live is-champ">
      <h2>
        <Glyph name="trophy" />
        {props.tournament.champion === entryOf(props.tournament, props.tournament.you) ? (props.tournament.format === 'duo' ? ' ¡Ganaron el torneo!' : ' ¡Ganaste el torneo!') : ` ¡${props.tournament.champion === null ? '' : entryName(props.tournament, props.tournament.champion, trainerShort)} ${props.tournament.format === 'duo' ? 'ganan' : 'gana'} el torneo!`}
      </h2>
      <p class="muted">{`${props.tournament.total} peleas jugadas.`}</p>
      <a class="btn primary" href="/" data-link="">
        Volver al inicio
      </a>
    </section>
  );
}

function LiveMatchCard(props: { tournament: Tournament; match: TournamentMatch; roundName: string; act: TournamentAction }) {
  const mine = () => playsIn(props.tournament, props.match);
  const seatName = (entry: number | null) => (entry === null ? undefined : entryName(props.tournament, entry));
  const [skipping, setSkipping] = createSignal(false);
  const skip = async () => {
    setSkipping(true);
    await props.act('/skip');
    setSkipping(false);
  };
  return (
    <section class={`card tour-live${mine() ? ' is-mine' : ''}`}>
      <div>
        <span class="chip pulse">● EN VIVO</span> <b>{`${seatName(props.match.seatA)} vs ${seatName(props.match.seatB)}`}</b>
        <span class="muted small">{` · ${props.roundName} · Pelea ${props.tournament.played + 1} de ${props.tournament.total}`}</span>
      </div>
      <a class="btn primary" href={`/b/${props.match.challengeId}`} data-link="">
        <Glyph name={mine() ? 'swords' : 'eye'} />
        {mine() ? ' ¡Ir a tu pelea!' : ' Mirar la pelea'}
      </a>
      <Show when={skippableBy(props.tournament, props.match)}>
        <button class="btn" type="button" disabled={skipping()} onClick={() => void skip()}>
          <Glyph name="skip" /> Simular
        </button>
      </Show>
    </section>
  );
}

function CountdownCard(props: { board: TournamentBoard; tournament: Tournament; nextAt: number }) {
  return (
    <section class="card tour-live">
      <b class="tour-next">
        <Show when={isDrawing(props.tournament, props.board.serverNow(), DRAW_LABEL_WINDOW_MS)} fallback={`Siguiente pelea en ${secondsLeft(props.nextAt, props.board.serverNow())}s`}>
          <Glyph name="dice" /> Sorteando las llaves…
        </Show>
      </b>
      <span class="muted small">{`${props.tournament.played} de ${props.tournament.total} peleas jugadas`}</span>
    </section>
  );
}

export function LiveBanner(props: { board: TournamentBoard; act: TournamentAction }) {
  const tournament = () => props.board.shown();
  const liveMatch = () => {
    const current = tournament().current;
    if (!current) return null;
    const round = tournament().rounds[current.round];
    return { match: round.matches[current.index], roundName: round.name };
  };
  return (
    <Switch>
      <Match when={tournament().status === 'finished'}>
        <ChampionCard board={props.board} tournament={tournament()} />
      </Match>
      <Match when={liveMatch()}>{(live) => <LiveMatchCard tournament={tournament()} match={live().match} roundName={live().roundName} act={props.act} />}</Match>
      <Match when={tournament().nextAt}>{(nextAt) => <CountdownCard board={props.board} tournament={tournament()} nextAt={nextAt()} />}</Match>
    </Switch>
  );
}
