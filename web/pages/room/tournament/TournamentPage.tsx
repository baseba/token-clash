import { createEffect, createMemo, createSignal, onCleanup, Show, untrack } from 'solid-js';
import { useNavigate, useParams } from '@solidjs/router';
import { api } from '../../../api/client.ts';
import { Glyph } from '../../../ui/Glyph.tsx';
import { LoadingScreen, loadingTextFor } from '../../../ui/LoadingScreen.tsx';
import { ModeGlyph } from '../../../ui/ModeGlyph.tsx';
import { ChatDock } from '../ChatDock.tsx';
import { createChatStore } from '../chat.ts';
import { connectTournamentFeed, type TournamentFeed } from '../tournament-feed.ts';
import { createWatchState, WatchControl, type WatchState } from '../WatchControl.tsx';
import { MODE_LABEL } from '../../../lib/battle.ts';
import { loadMe } from '../../../auth/session.ts';
import { toast } from '../../../state/toast.ts';
import { takeCameFromMatch } from '../tournament-handoff.ts';
import { createTournamentAlerts } from './alerts.ts';
import { createTournamentBoard } from './board.ts';
import { LiveBanner } from './LiveBanner.tsx';
import { TournamentBracket } from './TournamentBracket.tsx';
import { TournamentLobby, type TournamentAction } from './TournamentLobby.tsx';
import { BRACKET_HOLD_MS, followDelay, isClosed, STATUS_LABEL, tournamentPath, tournamentTitle, type Tournament } from './tournament.ts';

const tournamentURL = (id: string): string => `/api/tournaments/${id}`;
const fetchTournament = (id: string): Promise<Tournament> => api<{ tournament: Tournament }>(tournamentURL(id)).then((response) => response.tournament);

function TournamentHead(props: { tournament: Tournament; watch: WatchState }) {
  return (
    <section class="tour-head">
      <div class="row between">
        <h1>
          <Glyph name="trophy" />
          {` Torneo de ${props.tournament.size}`}
        </h1>
        <Show when={props.tournament.you !== null && props.tournament.status !== 'finished'}>
          <WatchControl watch={props.watch} />
        </Show>
      </div>
      <div class="row">
        <span class="chip">
          <ModeGlyph mode={props.tournament.mode} />
          {` ${MODE_LABEL[props.tournament.mode]}`}
        </span>
        <Show when={props.tournament.format === 'duo'}>
          <span class="chip">
            <Glyph name="users" /> 2 vs 2
          </span>
        </Show>
        <span class="chip">
          <Glyph name={props.tournament.visibility === 'public' ? 'globe' : 'lock'} />
          {props.tournament.visibility === 'public' ? ' Público' : ' Privado'}
        </span>
        <span class={`chip${props.tournament.status === 'running' ? ' pulse' : ''}`}>{STATUS_LABEL[props.tournament.status]}</span>
      </div>
    </section>
  );
}

function ClosedBanner(props: { tournament: Tournament }) {
  const cancelled = () => props.tournament.status === 'cancelled';
  return (
    <div class="card banner">
      <h2>{cancelled() ? 'Torneo cerrado' : 'Este torneo se cortó'}</h2>
      <p class="muted">{cancelled() ? 'El dueño cerró el torneo antes de partir.' : 'El servidor se reinició a mitad del torneo.'}</p>
      <a class="btn primary" href="/" data-link="">
        Ir al inicio
      </a>
    </div>
  );
}

function TournamentRoom(props: { id: string; initial: Tournament }) {
  const navigate = useNavigate();
  const id = untrack(() => props.id);
  const initial = untrack(() => props.initial);
  const arrived = takeCameFromMatch(id);
  document.title = tournamentTitle(initial);
  const board = createTournamentBoard(initial, arrived);
  const alerts = createTournamentAlerts(initial);
  let feed: TournamentFeed | null = null;
  const chat = createChatStore((message) => feed?.send(message) ?? false);
  const watch = createWatchState((open) => feed?.send({ type: 'watch', open }) ?? false);
  const shownAt = Date.now();
  let lastCurrent = arrived ? null : (initial.current?.challengeId ?? null);
  let followTimer: ReturnType<typeof setTimeout> | undefined;
  let alive = true;

  const follow = (challengeId: string) => {
    clearTimeout(followTimer);
    followTimer = setTimeout(() => navigate(`/b/${challengeId}`), followDelay(Date.now(), arrived ? shownAt + BRACKET_HOLD_MS : 0, board.busyUntil()));
  };
  const onTournament = (next: Tournament) => {
    const current = next.current?.challengeId ?? null;
    alerts.check(next);
    board.update(next);
    if (current && current !== lastCurrent) follow(current);
    lastCurrent = current;
  };
  const connect = () => connectTournamentFeed<Tournament>(id, { onTournament, onWatch: watch.set, onChatLog: chat.load, onChat: chat.add });
  feed = connect();

  const act: TournamentAction = async (path, request = {}, after) => {
    try {
      await api(`${tournamentURL(id)}${path}`, { method: 'POST', ...request });
      if (alive) after?.();
      return true;
    } catch (failure) {
      toast((failure as Error).message);
      return false;
    }
  };
  const reconnect = async () => {
    try {
      const tournament = await fetchTournament(id);
      if (alive) board.update(tournament);
    } catch (failure) {
      toast((failure as Error).message);
    }
    if (!alive) return;
    feed?.stop();
    feed = connect();
  };

  createEffect(
    () => board.shown().you === null && board.shown().status === 'running',
    (watching) => {
      document.body.dataset.watching = String(watching);
    },
  );
  onCleanup(() => {
    alive = false;
    clearTimeout(followTimer);
    feed?.stop();
    delete document.body.dataset.watching;
  });

  return (
    <>
      <Show when={!isClosed(board.shown())} fallback={<ClosedBanner tournament={board.shown()} />}>
        <TournamentHead tournament={board.shown()} watch={watch} />
        <Show
          when={board.shown().status === 'open'}
          fallback={
            <>
              <LiveBanner board={board} act={act} />
              <section class="card">
                <h2>Llaves</h2>
                <TournamentBracket board={board} />
              </section>
            </>
          }
        >
          <TournamentLobby tournament={board.shown()} act={act} onLeft={() => navigate('/')} onImported={reconnect} />
        </Show>
      </Show>
      <ChatDock chat={chat} />
    </>
  );
}

type TournamentView = { phase: 'loading' } | { phase: 'failed'; message: string } | { phase: 'ready'; tournament: Tournament };

function TournamentLoader(props: { id: string }) {
  const id = untrack(() => props.id);
  const [view, setView] = createSignal<TournamentView>({ phase: 'loading' });
  let alive = true;
  onCleanup(() => (alive = false));
  loadMe()
    .then(() => fetchTournament(id))
    .then(
      (tournament) => alive && setView({ phase: 'ready', tournament }),
      (failure: Error) => alive && setView({ phase: 'failed', message: failure.message }),
    );
  const ready = createMemo(() => {
    const shown = view();
    return shown.phase === 'ready' ? shown.tournament : undefined;
  });
  const failure = createMemo(() => {
    const shown = view();
    return shown.phase === 'failed' ? shown.message : undefined;
  });
  return (
    <Show
      when={ready()}
      keyed
      fallback={
        <Show when={failure()} fallback={<LoadingScreen text={loadingTextFor(tournamentPath(id))} />}>
          {(message) => (
            <div class="card banner">
              <h2>No encontré ese torneo</h2>
              <p class="muted">{message()}</p>
              <a class="btn" href="/" data-link="">
                Ir al inicio
              </a>
            </div>
          )}
        </Show>
      }
    >
      {(tournament) => <TournamentRoom id={id} initial={tournament} />}
    </Show>
  );
}

export function TournamentPage() {
  const params = useParams<{ id: string }>();
  return (
    <Show when={params.id} keyed>
      {(id) => <TournamentLoader id={id} />}
    </Show>
  );
}
