import { createEffect, createMemo, createSignal, Match, onCleanup, Show, Switch, untrack } from 'solid-js';
import { Portal } from '@solidjs/web';
import { useNavigate, useParams } from '@solidjs/router';
import { api } from '../../api/client.ts';
import { LoadingScreen, loadingTextFor } from '../../components/LoadingScreen.tsx';
import { createChatStore, type ChatMessage } from '../../components/room/chat.ts';
import { ChatDock } from '../../components/room/ChatDock.tsx';
import { connectLive, type LiveSocket } from '../../components/room/live-socket.ts';
import type { TournamentFeed } from '../../components/room/tournament-feed.ts';
import { roomBarSlot } from '../../shell/RoomBarSlot.tsx';
import { music } from '../../state/audio.ts';
import { loadMe, me, token } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';
import { createRoomAlerts, type RoomFrame } from './alerts.ts';
import { AbandonedBanner, ExpiredBanner, NotFoundBanner, RoomClosedBanner } from './Banners.tsx';
import { battleMusicFor, battlePath, battleTitle, type BattleFrame, type Challenge, type CountdownFrame, type LobbyFrame, type PlayerTag, type PreviewFrame } from './battle.ts';
import { createCombat, type Combat } from './combat.ts';
import { CombatView } from './CombatView.tsx';
import { CountdownView } from './CountdownView.tsx';
import { DuelLobby } from './DuelLobby.tsx';
import { followTournament } from './follow.ts';
import { OpenLobby } from './OpenLobby.tsx';
import { PreviewView } from './PreviewView.tsx';
import { createRoomBar, RoomBar } from './RoomBar.tsx';

type Stage = 'waiting' | 'open' | 'lobby' | 'countdown' | 'preview' | 'combat' | 'closed' | 'expired';

const isHost = (challenge: Challenge): boolean => {
  const user = me();
  return Boolean(user) && challenge.host.id === user!.id;
};

const firstStage = (challenge: Challenge): Stage => (challenge.status === 'open' ? 'open' : 'waiting');

function BattleRoom(props: { challenge: Challenge; reload: () => unknown }) {
  const navigate = useNavigate();
  const challenge = untrack(() => props.challenge);
  const finished = challenge.status === 'finished';
  document.title = battleTitle(challenge);
  const [stage, setStage] = createSignal<Stage>(firstStage(challenge));
  const [live, setLive] = createSignal(true);
  const [docked, setDocked] = createSignal(false);
  const [leftSide, setLeftSide] = createSignal<number | null>(null);
  const [lobby, setLobby] = createSignal<LobbyFrame | null>(null);
  const [countdown, setCountdown] = createSignal<CountdownFrame | null>(null);
  const [preview, setPreview] = createSignal<PreviewFrame | null>(null);
  const [closedByHost, setClosedByHost] = createSignal(false);
  let socket: LiveSocket | null = null;
  let follow: TournamentFeed | null = null;
  let combat: Combat | null = null;
  const send = (message: object): boolean => socket?.send(message) ?? false;
  const bar = createRoomBar(() => send({ t: 'watch' }));
  const alerts = createRoomAlerts(challenge);
  const chat = createChatStore(send);
  const windowSkin = untrack(() => me()?.shop?.equipped?.window);

  const startCombat = (io: Parameters<typeof createCombat>[1]) => {
    combat = createCombat(challenge, io, windowSkin);
    setStage('combat');
    music.play(battleMusicFor(challenge));
    return combat;
  };

  const teardown = () => {
    socket?.stop();
    follow?.stop();
    combat?.destroy();
    setLive(false);
  };

  const receive = (message: RoomFrame & { error?: string; messages?: ChatMessage[]; message?: ChatMessage; open?: boolean; reason?: string; host?: boolean }) => {
    if (message.t === 'error') return toast(message.error!);
    if (message.t === 'chatLog') return chat.load(message.messages!);
    if (message.t === 'chat') return chat.add(message.message!);
    if (message.t === 'watch') return bar.watch.set(Boolean(message.open));
    setDocked(true);
    alerts.check(message);
    if (message.t === 'closed') {
      teardown();
      setClosedByHost(isHost(challenge));
      setStage(message.reason === 'expired' ? 'expired' : 'closed');
      return;
    }
    if (message.t === 'reopened') {
      if (!message.host) return void navigate('/');
      toast('Tu rival salió de la sala. Sigue abierta para que entre otro.');
      return void props.reload();
    }
    if ('you' in message) bar.update(message.you ?? null, ((message as LobbyFrame).players ?? message.state?.sides ?? message.preview?.sides ?? null) as PlayerTag[] | null);
    if (message.t === 'lobby') {
      setLobby(message as LobbyFrame);
      setStage('lobby');
      return;
    }
    if (message.t === 'countdown') {
      setCountdown(message as unknown as CountdownFrame);
      setStage('countdown');
      return;
    }
    if (message.preview) {
      setPreview(message as PreviewFrame);
      setStage('preview');
      return;
    }
    if (!message.state) return;
    (combat ?? startCombat({ sendAction: (action) => void send({ t: 'act', action }), sendSeen: (turn) => void send({ t: 'seen', turn }), sendSurrender: () => void send({ t: 'surrender' }), onLeftSide: setLeftSide })).push(message as BattleFrame);
  };

  if (challenge.tournament) follow = followTournament({ id: challenge.id, tournament: challenge.tournament }, { resultShown: () => combat?.resultShown() ?? null, navigate: (path) => navigate(path) });

  createEffect(
    () => undefined,
    () => {
      if (finished) {
        const final = challenge.final!;
        const seat = untrack(() => me()?.id);
        const found = seat ? final.sides.findIndex((side) => side.trainerId === seat) : -1;
        const you = found === -1 ? null : found;
        bar.update(you, final.sides);
        startCombat({ sendAction: () => undefined, sendSeen: () => undefined, sendSurrender: null }).push({ state: final, you, actions: [], deadline: null });
        return;
      }
      socket = connectLive(() => ({ t: 'hello', room: challenge.id, token: token() }), receive);
    },
  );

  onCleanup(() => {
    socket?.stop();
    follow?.stop();
    combat?.destroy();
  });

  return (
    <>
      <Switch>
        <Match when={stage() === 'waiting'}>
          <LoadingScreen text={loadingTextFor(battlePath(challenge.id))} />
        </Match>
        <Match when={stage() === 'open'}>
          <OpenLobby challenge={challenge} navigate={(path) => navigate(path)} onAccepted={() => socket?.reconnect()} />
        </Match>
        <Match when={stage() === 'lobby' && lobby()}>
          <DuelLobby challenge={challenge} frame={lobby()!} send={send} navigate={(path) => navigate(path)} />
        </Match>
        <Match when={stage() === 'countdown' && countdown()}>
          <CountdownView challenge={challenge} frame={countdown()!} />
        </Match>
        <Match when={stage() === 'preview' && preview()}>
          <PreviewView challenge={challenge} frame={preview()!} send={{ pick: (picks) => send({ t: 'pick', picks }), draft: (picks) => send({ t: 'choosing', picks }), reroll: (index) => send({ t: 'reroll', index }) }} />
        </Match>
        <Match when={stage() === 'combat' && combat}>
          <CombatView challenge={challenge} combat={combat!} bar={bar} />
        </Match>
        <Match when={stage() === 'expired'}>
          <ExpiredBanner />
        </Match>
        <Match when={stage() === 'closed'}>
          <RoomClosedBanner hostName={challenge.host.name} mine={closedByHost()} />
        </Match>
      </Switch>
      <Show when={live()}>
        <Portal mount={roomBarSlot()}>
          <RoomBar challenge={challenge} bar={bar} />
        </Portal>
      </Show>
      <Show when={live() && docked()}>
        <ChatDock chat={chat} leftSide={leftSide()} />
      </Show>
    </>
  );
}

type BattleLoad = { phase: 'loading' } | { phase: 'failed'; message: string } | { phase: 'ready'; challenge: Challenge };

function ClosedChallenge(props: { challenge: Challenge }) {
  return (
    <Switch>
      <Match when={props.challenge.status === 'cancelled'}>
        <RoomClosedBanner hostName={props.challenge.host.name} mine={isHost(props.challenge)} />
      </Match>
      <Match when={props.challenge.status === 'expired'}>
        <ExpiredBanner />
      </Match>
      <Match when={props.challenge.status === 'abandoned'}>
        <AbandonedBanner />
      </Match>
    </Switch>
  );
}

const CLOSED = new Set(['cancelled', 'expired', 'abandoned']);

function BattleLoader(props: { id: string }) {
  const id = untrack(() => props.id);
  const [view, setView] = createSignal<BattleLoad>({ phase: 'loading' });
  let alive = true;
  onCleanup(() => (alive = false));
  const load = () =>
    loadMe()
      .then(() => api<{ challenge: Challenge }>(`/api/challenges/${id}`))
      .then(
        ({ challenge }) => {
          if (!alive) return;
          document.title = battleTitle(challenge);
          setView({ phase: 'ready', challenge });
        },
        (failure: Error) => alive && setView({ phase: 'failed', message: failure.message }),
      );
  load();
  const ready = createMemo(() => {
    const shown = view();
    return shown.phase === 'ready' ? shown.challenge : undefined;
  });
  const failure = createMemo(() => {
    const shown = view();
    return shown.phase === 'failed' ? shown.message : undefined;
  });
  return (
    <Show when={ready()} keyed fallback={<Show when={failure()} fallback={<LoadingScreen text={loadingTextFor(battlePath(id))} />}>{(message) => <NotFoundBanner message={message()} />}</Show>}>
      {(challenge) => (CLOSED.has(challenge.status) ? <ClosedChallenge challenge={challenge} /> : <BattleRoom challenge={challenge} reload={load} />)}
    </Show>
  );
}

export function BattlePage() {
  const params = useParams<{ id: string }>();
  return (
    <Show when={params.id} keyed>
      {(id) => <BattleLoader id={id} />}
    </Show>
  );
}
