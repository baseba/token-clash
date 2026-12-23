import { expect, test } from 'vitest';
import type { RoomFrame } from '../battle/alerts.ts';
import type { QueueParty } from '../../../api/party.ts';
import { battleNote, pathOf, queueNote, tournamentNote } from './my-rooms.ts';

const note = (frame: object) => battleNote(frame as RoomFrame);
const tournament = (extra: object) => tournamentNote({ status: 'open', you: 0, size: 2, seats: [{ ready: false }, { ready: true }], ...extra } as Parameters<typeof tournamentNote>[0]);
const queue = (extra: object) => queueNote({ format: 'duo', seats: [{}, null, null, {}], ...extra } as QueueParty);

test('each room goes back to its own page', () => {
  expect(pathOf({ kind: 'battle', id: 'duel1', open: true })).toBe('/b/duel1');
  expect(pathOf({ kind: 'tournament', id: 'tour1' })).toBe('/t/tour1');
  expect(pathOf({ kind: 'queue', id: 'solo1', format: 'doubles' })).toBe('/cola/solo1');
  expect(pathOf({ kind: 'queue', id: 'duo1', format: 'duo' })).toBe('/cola/duo1?formato=duo');
});

test('a battle left behind is urgent only when it waits for you', () => {
  expect(note({ type: 'waiting', watchers: 1 })).toEqual({ text: 'Esperando rival…', urgent: false });
  expect(note({ type: 'lobby', you: 0, players: [{ ready: false }, { ready: true }] })?.urgent).toBe(true);
  expect(note({ type: 'lobby', you: 0, players: [{ ready: true }, { ready: false }] })?.urgent).toBe(false);
  expect(note({ type: 'preview', you: 1, preview: { sides: [{ ready: true }, { ready: false }] } })?.urgent).toBe(true);
  expect(note({ type: 'preview', you: 0, preview: { sides: [{ ready: true }, { ready: false }] } })?.urgent).toBe(false);
  expect(note({ you: 0, state: { status: 'active', turn: 3 }, actions: [{}] })).toEqual({ text: 'Turno 3: te toca', urgent: true });
  expect(note({ you: 0, state: { status: 'active', turn: 3 }, actions: [{}], forced: true })?.urgent).toBe(false);
  expect(note({ you: 0, state: { status: 'active', turn: 3 }, actions: [] })?.urgent).toBe(false);
});

test('a finished battle says it is over, and a chat message says nothing about the battle', () => {
  expect(note({ you: 0, state: { status: 'finished', turn: 9 }, actions: [] })).toEqual({ text: 'La pelea terminó', urgent: false, over: true });
  expect(note({ type: 'chat', message: {} })).toBeNull();
});

test('a tournament counts the free seats, asks for your ready once it is full, and then waits for your match', () => {
  expect(tournament({ size: 4 })).toEqual({ text: 'Faltan 2 jugadores', urgent: false });
  expect(tournament({ size: 3 }).text).toBe('Falta 1 jugador');
  expect(tournament({}).urgent).toBe(true);
  expect(tournament({ you: 1 }).urgent).toBe(false);
  expect(tournament({ status: 'running' }).text).toBe('Espera tu próxima pelea…');
});

test('a queue says whether it looks for a rival or waits for players', () => {
  expect(queue({ format: 'doubles' }).text).toBe('Buscando rival…');
  expect(queue({}).text).toBe('Faltan 2 jugadores');
  expect(queue({ seats: [{}, {}, {}, null] }).text).toBe('Falta 1 jugador');
  expect(queue({ seats: [{}, {}, {}, {}] }).text).toBe('Sala completa: empieza la batalla…');
});
