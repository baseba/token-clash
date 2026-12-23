import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { AppConfig } from '../../platform/config/app-config.js';
import type { AccountsService } from '../../trainers/application/accounts.service.js';
import type { TrainersService } from '../../trainers/application/trainers.service.js';
import type { Trainer } from '../../trainers/domain/trainer.js';
import type { ChallengeRepository } from '../domain/arena.repositories.js';
import type { Challenge } from '../domain/challenge.js';
import type { ArenaViews } from './arena-views.js';
import { DuelService } from './duel.service.js';
import type { LiveBattleService } from './live-battle.service.js';
import type { LobbyService } from './lobby.service.js';
import { Presence, type Room } from './presence.js';
import type { TeamPreviewService } from './team-preview.service.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const SNORLAX = { id: 'snorlax', finalID: 143, baseID: 143, rarity: 'rare', level: 50, ivs: IV } as unknown as RosterEntry;
const PIKACHU = { id: 'pikachu', finalID: 25, baseID: 25, rarity: 'rare', level: 50, ivs: IV } as unknown as RosterEntry;
const EEVEE = { id: 'eevee', finalID: 133, baseID: 133, rarity: 'rare', level: 50, ivs: IV } as unknown as RosterEntry;
const trainer = (id: string) => ({ id, name: id, collection: [SNORLAX, PIKACHU, EEVEE], teamSnapshot: (): RosterEntry[] => [{} as RosterEntry, {} as RosterEntry] }) as unknown as Trainer;

const startsCountdown = (room: Room) => {
  room.phase = { kind: 'countdown', startedAt: 0, endsAt: 0, players: [], tournament: null, waiting: null };
};

function duels(startCountdown: (room: Room) => void, save: (challenge: Challenge) => void = () => {}) {
  const saved: Challenge[] = [];
  const presence = new Presence();
  const service = new DuelService(
    AppConfig.fromEnv({}),
    {
      save: (challenge: Challenge) => {
        save(challenge);
        saved.push(challenge);
      },
    } as unknown as ChallengeRepository,
    {} as unknown as TrainersService,
    {} as unknown as AccountsService,
    presence,
    {} as unknown as ArenaViews,
    {} as unknown as LobbyService,
    { startCountdown, open: () => {} } as unknown as TeamPreviewService,
    {} as unknown as LiveBattleService,
  );
  return { service, saved, presence };
}

test('a queued battle is saved once its countdown has started', () => {
  const { service, saved, presence } = duels(startsCountdown);
  const challenge = service.startQueued({ mode: 'team', home: trainer('ana'), away: trainer('beto') });
  assert.deepEqual(saved, [challenge]);
  assert.equal(presence.findRoom(challenge.id)?.phase.kind, 'countdown');
});

test('a queued battle whose countdown fails to start leaves no challenge and no room behind', () => {
  const opened: Room[] = [];
  const { service, saved, presence } = duels((room) => {
    opened.push(room);
    throw new Error('no countdown');
  });
  assert.throws(() => service.startQueued({ mode: 'team', home: trainer('ana'), away: trainer('beto') }), /no countdown/);
  assert.deepEqual(saved, []);
  assert.equal(opened.length, 1);
  assert.equal(presence.findRoom(opened[0].challenge.id), undefined);
});

test('a queued battle that fails to save leaves no room counting down behind', () => {
  const rooms: Room[] = [];
  const { service, saved, presence } = duels(startsCountdown, (challenge) => {
    rooms.push(...[presence.findRoom(challenge.id)].filter((room) => room !== undefined));
    throw new Error('disk full');
  });
  assert.throws(() => service.startQueued({ mode: 'team', home: trainer('ana'), away: trainer('beto') }), /disk full/);
  assert.deepEqual(saved, []);
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].phase.kind, 'waiting');
  assert.equal(presence.findRoom(rooms[0].challenge.id), undefined);
});

test('a 2 vs 2 room starts with its four seats, leader and partner on one side, AIs with their own teams', () => {
  const { service, presence } = duels(startsCountdown);
  const challenge = service.startTable({ mode: 'team', seats: [{ trainer: trainer('ana') }, { trainer: trainer('caro') }, { trainer: trainer('beto') }, { ai: 'easy', id: 'ai:easy#1', name: 'nora ai - fácil' }] });
  assert.deepEqual(challenge.seats().map((seat) => [seat.id, seat.side]), [['ana', 0], ['beto', 1], ['caro', 0], ['ai:easy#1', 1]]);
  assert.deepEqual([challenge.mode, challenge.ai ?? null, challenge.lineup.format], ['team', null, 'duo']);
  assert.equal(challenge.seats()[3].team.length, 6);
  assert.equal(presence.findRoom(challenge.id)?.phase.kind, 'countdown');
});

test('a random 2 vs 2 rolls a party from each player collection', () => {
  const { service } = duels(startsCountdown);
  const challenge = service.startTable({ mode: 'random', seats: [{ trainer: trainer('ana') }, { trainer: trainer('caro') }, { trainer: trainer('beto') }, { trainer: trainer('dani') }] });
  assert.equal(challenge.mode, 'random');
  for (const seat of challenge.seats()) assert.deepEqual(seat.team.map((entry) => entry.finalID).sort((a, b) => a - b), [25, 133, 143], seat.id);
});

test('a 2 vs 2 against the AI is no longer started from outside its room', () => {
  const { service } = duels(() => {});
  assert.throws(() => service.startAgainstAi(trainer('ana'), { mode: 'team', level: 'easy', format: 'duo' }), /sala/);
});
