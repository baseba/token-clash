import { api, token } from '../../../api/client.ts';
import { QUEUE_SEARCH, type QueueFormat } from '../../../lib/battle.ts';
import { createLive } from '../../../state/live.ts';
import { createRoomAlerts, type RoomFrame } from '../battle/alerts.ts';
import { battlePath } from '../battle/battle.ts';
import { connectLive, type LiveSocket } from '../live-socket.ts';
import { freeSeatCount, type QueueFrame, type QueueParty } from '../../../api/party.ts';
import { createTournamentAlerts } from '../tournament/alerts.ts';
import { tournamentPath, type Tournament } from '../tournament/tournament.ts';

export type MyRoom = { kind: 'battle'; id: string; open: boolean } | { kind: 'tournament'; id: string } | { kind: 'queue'; id: string; format: QueueFormat };

export interface RoomNote {
  text: string;
  urgent: boolean;
  over?: boolean;
}

export interface KeptRoom {
  room: MyRoom;
  path: string;
  note: RoomNote | null;
}

export function pathOf(room: MyRoom): string {
  switch (room.kind) {
    case 'battle':
      return battlePath(room.id);
    case 'tournament':
      return tournamentPath(room.id);
    case 'queue':
      return `/cola/${room.id}${QUEUE_SEARCH[room.format]}`;
  }
}

const calm = (text: string): RoomNote => ({ text, urgent: false });
const urgent = (text: string): RoomNote => ({ text, urgent: true });

export function battleNote(frame: RoomFrame): RoomNote | null {
  if (frame.type === 'waiting') return calm('Esperando rival…');
  if (frame.type === 'countdown') return urgent('La pelea está por empezar');
  if (frame.type === 'lobby' && 'players' in frame) return frame.you !== null && !frame.players[frame.you].ready ? urgent('Tu rival llegó: falta tu «¡Estoy listo!»') : calm('Esperando a que tu rival esté listo…');
  if ('preview' in frame) return frame.you !== null && !frame.preview.sides[frame.you]?.ready ? urgent('Elige tu equipo') : calm('Esperando a que tu rival elija…');
  if (!('state' in frame)) return null;
  if (frame.state.status === 'finished') return { ...calm('La pelea terminó'), over: true };
  return frame.actions.length > 0 && !frame.forced ? urgent(`Turno ${frame.state.turn}: te toca`) : calm(`Turno ${frame.state.turn}: espera tu turno…`);
}

export function tournamentNote(tournament: Pick<Tournament, 'status' | 'you' | 'seats' | 'size'>): RoomNote {
  if (tournament.status !== 'open') return calm('Espera tu próxima pelea…');
  const missing = tournament.size - tournament.seats.length;
  if (missing > 0) return calm(missing === 1 ? 'Falta 1 jugador' : `Faltan ${missing} jugadores`);
  return tournament.you !== null && !tournament.seats[tournament.you].ready ? urgent('Está lleno: falta tu «¡Estoy listo!»') : calm('Esperando a que todos estén listos…');
}

export function queueNote(party: Pick<QueueParty, 'format' | 'seats'>): RoomNote {
  if (party.format === 'doubles') return calm('Buscando rival…');
  const free = freeSeatCount(party);
  if (free > 0) return calm(free === 1 ? 'Falta 1 jugador' : `Faltan ${free} jugadores`);
  return calm('Sala completa: empieza la batalla…');
}

const samePage = (path: string, pathname: string): boolean => path.split('?')[0] === pathname;

interface RoomWatch {
  note: (note: RoomNote) => void;
  changed: () => Promise<void>;
  follow: (path: string) => void;
  away: () => boolean;
}

function keepBattle(room: Extract<MyRoom, { kind: 'battle' }>, watch: RoomWatch): LiveSocket {
  const alerts = createRoomAlerts({ id: room.id, status: room.open ? 'open' : 'active' });
  let waiting = room.open;
  return connectLive(
    () => ({ type: 'hello', room: room.id, token: token() }),
    (message) => {
      const frame = message as RoomFrame;
      if (frame.type === 'closed' || frame.type === 'reopened' || frame.type === 'error') return void watch.changed();
      if (watch.away()) alerts.check(frame);
      const note = battleNote(frame);
      if (!note) return;
      watch.note(note);
      const starts = frame.type === 'countdown' || 'preview' in frame;
      if (starts && waiting) watch.follow(pathOf(room));
      waiting = frame.type === 'waiting' || frame.type === 'lobby';
    },
  );
}

function keepTournament(room: Extract<MyRoom, { kind: 'tournament' }>, watch: RoomWatch, ownsBattle: (id: string) => boolean): LiveSocket {
  let alerts: ReturnType<typeof createTournamentAlerts> | null = null;
  let seen: string | null = null;
  const matchStarted = async (challengeId: string | null) => {
    await watch.changed();
    if (challengeId && ownsBattle(challengeId)) watch.follow(battlePath(challengeId));
  };
  return connectLive(
    () => ({ type: 'tour', id: room.id, token: token() }),
    (message) => {
      if (message.type === 'error') return void watch.changed();
      if (message.type !== 'tour') return;
      const tournament = message.tournament as Tournament;
      alerts ??= createTournamentAlerts(tournament);
      if (watch.away()) alerts.check(tournament);
      watch.note(tournamentNote(tournament));
      const current = tournament.current?.challengeId ?? null;
      const state = `${tournament.status}:${tournament.you}:${current}`;
      if (seen !== null && seen !== state) void matchStarted(current);
      seen = state;
    },
  );
}

function keepQueue(room: Extract<MyRoom, { kind: 'queue' }>, watch: RoomWatch): LiveSocket {
  let searched = false;
  const socket: LiveSocket = connectLive(
    () => {
      searched = false;
      return { type: 'party', id: room.id, token: token() };
    },
    (message) => {
      const frame = message as QueueFrame;
      if (frame.type === 'gone' || frame.type === 'foreign' || frame.type === 'refused') return void watch.changed();
      if (frame.type !== 'party') return;
      const { party } = frame;
      if (party.state.kind === 'matched') return watch.follow(battlePath(party.state.room));
      if (party.state.kind === 'closed') return void watch.changed();
      watch.note(queueNote(party));
      if (party.format === 'doubles' && party.state.kind === 'gathering' && !searched) socket.send({ type: 'party-search' });
      searched = true;
    },
  );
  return socket;
}

export function createMyRooms(navigate: (path: string) => void) {
  const [rooms, setRooms] = createLive<KeptRoom[]>([]);
  const sockets = new Map<string, LiveSocket>();
  let kept: KeptRoom[] = [];
  let pathname = '';
  let asked = 0;

  const show = (next: KeptRoom[]) => {
    kept = next;
    setRooms(next);
  };

  const away = (path: string): boolean => !samePage(path, pathname);

  const connect = (room: MyRoom): LiveSocket => {
    const path = pathOf(room);
    const watch: RoomWatch = {
      note: (note) => show(kept.map((shown) => (shown.path === path ? { ...shown, note } : shown))),
      changed: refresh,
      follow: (target) => {
        if (away(path) && away(target)) navigate(target);
      },
      away: () => away(path),
    };
    switch (room.kind) {
      case 'battle':
        return keepBattle(room, watch);
      case 'tournament':
        return keepTournament(room, watch, (id) => kept.some((shown) => shown.room.kind === 'battle' && shown.room.id === id));
      case 'queue':
        return keepQueue(room, watch);
    }
  };

  const connectAway = () => {
    const wanted = new Set(kept.filter((shown) => away(shown.path) && !shown.note?.over).map((shown) => shown.path));
    for (const [path, socket] of sockets) {
      if (wanted.has(path)) continue;
      socket.stop();
      sockets.delete(path);
    }
    for (const { room, path } of kept) if (wanted.has(path) && !sockets.has(path)) sockets.set(path, connect(room));
  };

  async function refresh(): Promise<void> {
    asked += 1;
    const request = asked;
    const seated = token() ? await api<{ rooms: MyRoom[] }>('/api/me/rooms').then((answer) => answer.rooms, () => null) : [];
    if (request !== asked) return;
    if (seated) {
      const before = new Map(kept.map((shown) => [shown.path, shown]));
      const listed = seated.map((room) => ({ room, path: pathOf(room), note: before.get(pathOf(room))?.note ?? null }));
      const finished = token() ? kept.filter((shown) => shown.note?.over && away(shown.path) && !listed.some((room) => room.path === shown.path)) : [];
      show([...listed, ...finished]);
    }
    connectAway();
  }

  return {
    rooms,
    visit(next: string) {
      pathname = next;
      return refresh();
    },
    stop() {
      asked += 1;
      for (const socket of sockets.values()) socket.stop();
      sockets.clear();
    },
  };
}
