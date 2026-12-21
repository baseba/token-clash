import { createMemo, createSignal, Match, onCleanup, onSettled, Show, Switch, untrack } from 'solid-js';
import { Portal } from '@solidjs/web';
import { useNavigate, useParams } from '@solidjs/router';
import { api } from '../../../api/client.ts';
import { LoadingScreen, loadingTextFor } from '../../../ui/LoadingScreen.tsx';
import { createChatStore } from '../chat.ts';
import { ChatDock } from '../ChatDock.tsx';
import { connectLive, type LiveSocket } from '../live-socket.ts';
import type { TournamentFeed } from '../tournament-feed.ts';
import { roomBarSlot } from '../../../shell/RoomBarSlot.tsx';
import { music } from '../../../state/audio.ts';
import { loadMe, me, token } from '../../../auth/session.ts';
import { toast } from '../../../state/toast.ts';
import { createRoomAlerts, type RoomFrame } from './alerts.ts';
import { AbandonedBanner, ExpiredBanner, NotFoundBanner, RoomClosedBanner } from './Banners.tsx';
import { trainerShort } from '../names.ts';
import { battleMusicFor, battlePath, battleTitle, type BattleFrame, type Challenge, type CountdownFrame, type LobbyFrame, type PlayerTag, type PreviewFrame } from './battle.ts';
import { createCombat, type Combat } from './combat/engine/combat.ts';
import { CombatView } from './combat/CombatView.tsx';
import { CountdownView } from './lobby/CountdownView.tsx';
import { DuelLobby } from './lobby/DuelLobby.tsx';
import { followTournament } from './follow.ts';
import { OpenLobby } from './lobby/OpenLobby.tsx';
import { PreviewView } from './prep/PreviewView.tsx';
import { createPrep, type Prep } from './prep/prep-state.ts';
import { createRoomBar, RoomBar } from './RoomBar.tsx';

type Room =
  | { stage: 'waiting' }
  | { stage: 'open' }
  | { stage: 'lobby'; frame: LobbyFrame }
  | { stage: 'countdown'; frame: CountdownFrame }
  | { stage: 'preview'; prep: Prep }
  | { stage: 'combat'; combat: Combat }
  | { stage: 'closed'; mine: boolean }
  | { stage: 'expired' };

type SeatedFrame = LobbyFrame | CountdownFrame | PreviewFrame | BattleFrame;

const isHost = (challenge: Challenge): boolean => me()?.id === challenge.host.id;

const firstRoom = (challenge: Challenge): Room => (challenge.status === 'open' ? { stage: 'open' } : { stage: 'waiting' });

const isSeated = (message: RoomFrame): message is SeatedFrame => (message.type === 'lobby' || message.type === 'countdown' ? 'players' in message : 'preview' in message || 'state' in message);

const withPartner = (player: PlayerTag & { partner?: { name: string } }): PlayerTag => (player.partner ? { ...player, name: `${trainerShort(player.name)} y ${trainerShort(player.partner.name)}` } : player);

const tagsOf = (frame: SeatedFrame): PlayerTag[] => ('players' in frame ? frame.players.map(withPartner) : 'preview' in frame ? frame.preview.sides : frame.state.sides);

function BattleRoom(props: { challenge: Challenge; reload: () => unknown }) {
  const navigate = useNavigate();
  const challenge = untrack(() => props.challenge);
  document.title = battleTitle(challenge);
  const [room, setRoom] = createSignal<Room>(firstRoom(challenge));
  const [docked, setDocked] = createSignal(false);
  const [leftSide, setLeftSide] = createSignal<number | null>(null);
  let socket: LiveSocket | null = null;
  let follow: TournamentFeed | null = null;
  let combat: Combat | null = null;
  let prep: Prep | null = null;
  const send = (message: object): boolean => socket?.send(message) ?? false;
  const bar = createRoomBar((open) => send({ type: 'watch', open }));
  const alerts = createRoomAlerts(challenge);
  const chat = createChatStore(send);
  const windowSkin = untrack(() => me()?.shop?.equipped?.window);
  const live = () => {
    const stage = room().stage;
    return stage !== 'closed' && stage !== 'expired';
  };
  const lobby = createMemo(() => {
    const current = room();
    return current.stage === 'lobby' ? current.frame : null;
  });
  const countdown = createMemo(() => {
    const current = room();
    return current.stage === 'countdown' ? current.frame : null;
  });
  const preview = createMemo(() => {
    const current = room();
    return current.stage === 'preview' ? current.prep : null;
  });
  const fighting = createMemo(() => {
    const current = room();
    return current.stage === 'combat' ? current.combat : null;
  });
  const closedBy = createMemo(() => {
    const current = room();
    return current.stage === 'closed' ? current : null;
  });

  const startCombat = (io: Parameters<typeof createCombat>[1]) => {
    const started = createCombat(challenge, io, windowSkin);
    combat = started;
    setRoom({ stage: 'combat', combat: started });
    music.play(battleMusicFor(challenge));
    return started;
  };

  const leavePreview = () => {
    prep?.destroy();
    prep = null;
  };

  const showPreview = (frame: PreviewFrame) => {
    if (prep) {
      prep.receive(frame);
      return;
    }
    prep = createPrep(challenge, frame, { pick: (picks) => send({ type: 'pick', picks }), draft: (picks) => send({ type: 'choosing', picks }), reroll: (index) => send({ type: 'reroll', index }) });
    setRoom({ stage: 'preview', prep });
  };

  const teardown = () => {
    socket?.stop();
    follow?.stop();
    leavePreview();
    combat?.destroy();
  };

  const receive = (message: RoomFrame) => {
    if (message.type === 'error') return toast(message.error);
    if (message.type === 'chatLog') return chat.load(message.messages);
    if (message.type === 'chat') return chat.add(message.message);
    if (message.type === 'watch') return bar.watch.set(Boolean(message.open));
    setDocked(true);
    alerts.check(message);
    if (message.type === 'closed') {
      teardown();
      setRoom(message.reason === 'expired' ? { stage: 'expired' } : { stage: 'closed', mine: isHost(challenge) });
      return;
    }
    if (message.type === 'reopened') {
      if (!message.host) return void navigate('/');
      toast('Tu rival salió de la sala. Sigue abierta para que entre otro.');
      return void props.reload();
    }
    if (!isSeated(message)) return;
    bar.update(message.you, tagsOf(message));
    if ('preview' in message) return showPreview(message);
    leavePreview();
    if (message.type === 'lobby') return setRoom({ stage: 'lobby', frame: message });
    if (message.type === 'countdown') return setRoom({ stage: 'countdown', frame: message });
    if (message.type === 'skipped') {
      combat?.destroy();
      combat = null;
    }
    (combat ?? startCombat({ sendAction: (action) => void send({ type: 'act', action }), sendOrder: (actions) => void send({ type: 'act', actions }), sendSeen: (turn) => void send({ type: 'seen', turn }), sendSurrender: () => void send({ type: 'surrender' }), onLeftSide: setLeftSide })).push(message);
  };

  if (challenge.tournament) follow = followTournament({ id: challenge.id, tournament: challenge.tournament }, { resultShown: () => combat?.resultShown() ?? null, navigate: (path) => navigate(path) });

  onSettled(() => {
    if (challenge.status === 'finished') {
      const final = challenge.final;
      const seat = untrack(() => me()?.id);
      const found = seat ? final.sides.findIndex((side) => side.trainerId === seat) : -1;
      const you = found === -1 ? null : found;
      bar.update(you, final.sides);
      startCombat({ sendAction: () => undefined, sendOrder: () => undefined, sendSeen: () => undefined, sendSurrender: null }).push({ state: final, you, actions: [], deadline: null, duo: final.duo });
      return;
    }
    socket = connectLive(() => ({ type: 'hello', room: challenge.id, token: token() }), (message) => receive(message as RoomFrame));
  });

  onCleanup(teardown);

  return (
    <>
      <Switch>
        <Match when={room().stage === 'waiting'}>
          <LoadingScreen text={loadingTextFor(battlePath(challenge.id))} />
        </Match>
        <Match when={room().stage === 'open'}>
          <OpenLobby challenge={challenge} navigate={(path) => navigate(path)} onAccepted={() => socket?.reconnect()} />
        </Match>
        <Match when={lobby()}>{(shownLobby) => <DuelLobby challenge={challenge} frame={shownLobby()} send={send} navigate={(path) => navigate(path)} />}</Match>
        <Match when={countdown()}>{(shownCountdown) => <CountdownView challenge={challenge} frame={shownCountdown()} />}</Match>
        <Match when={preview()} keyed>
          {(shownPreview) => <PreviewView prep={shownPreview} />}
        </Match>
        <Match when={fighting()} keyed>
          {(shownCombat) => <CombatView challenge={challenge} combat={shownCombat} bar={bar} />}
        </Match>
        <Match when={room().stage === 'expired'}>
          <ExpiredBanner />
        </Match>
        <Match when={closedBy()}>{(shownClosed) => <RoomClosedBanner hostName={challenge.host.name} mine={shownClosed().mine} />}</Match>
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
  void load();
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
