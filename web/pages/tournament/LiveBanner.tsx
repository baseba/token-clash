import { createEffect, Match, Show, Switch } from 'solid-js';
import { Glyph } from '../../components/Glyph.tsx';
import { confettiOn } from '../../components/room/confetti.ts';
import { trainerShort } from '../../components/room/names.ts';
import type { TournamentBoard } from './board.ts';
import { DRAW_LABEL_WINDOW_MS, isDrawing, playsIn, secondsLeft, type Tournament, type TournamentMatch } from './tournament.ts';

function ChampionCard(props: { board: TournamentBoard; tournament: Tournament }) {
  let card!: HTMLElement;
  createEffect(
    () => undefined,
    () => {
      if (props.board.takeConfetti()) confettiOn(card);
    },
  );
  const champion = () => props.tournament.seats[props.tournament.champion!];
  return (
    <section ref={card} class="card tour-live is-champ">
      <h2>
        <Glyph name="trophy" />
        {props.tournament.champion === props.tournament.you ? ' ¡Ganaste el torneo!' : ` ¡${trainerShort(champion()?.name)} gana el torneo!`}
      </h2>
      <p class="muted">{`${props.tournament.total} peleas jugadas.`}</p>
      <a class="btn primary" href="/" data-link="">
        Volver al inicio
      </a>
    </section>
  );
}

function LiveMatchCard(props: { tournament: Tournament; match: TournamentMatch; roundName: string }) {
  const mine = () => playsIn(props.tournament, props.match);
  const seatName = (seat: number | null) => (seat === null ? undefined : props.tournament.seats[seat]?.name);
  return (
    <section class={`card tour-live${mine() ? ' is-mine' : ''}`}>
      <div>
        <span class="chip pulse">● EN VIVO</span> <b>{`${seatName(props.match.a)} vs ${seatName(props.match.b)}`}</b>
        <span class="muted small">{` · ${props.roundName} · Pelea ${props.tournament.played + 1} de ${props.tournament.total}`}</span>
      </div>
      <a class="btn primary" href={`/b/${props.match.challengeId}`} data-link="">
        <Glyph name={mine() ? 'swords' : 'eye'} />
        {mine() ? ' ¡Ir a tu pelea!' : ' Mirar la pelea'}
      </a>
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

export function LiveBanner(props: { board: TournamentBoard }) {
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
      <Match when={liveMatch()}>{(live) => <LiveMatchCard tournament={tournament()} match={live().match} roundName={live().roundName} />}</Match>
      <Match when={tournament().nextAt}>{(nextAt) => <CountdownCard board={props.board} tournament={tournament()} nextAt={nextAt()} />}</Match>
    </Switch>
  );
}
