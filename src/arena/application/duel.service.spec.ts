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

const trainer = (id: string) => ({ id, name: id, teamSnapshot: (): RosterEntry[] => [{} as RosterEntry, {} as RosterEntry] }) as unknown as Trainer;

const alone = (id: string) => ({ leader: trainer(id), partner: null });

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
  const challenge = service.startQueued({ format: 'doubles', home: alone('ana'), away: alone('beto') });
  assert.deepEqual(saved, [challenge]);
  assert.equal(presence.findRoom(challenge.id)?.phase.kind, 'countdown');
});

test('a queued battle whose countdown fails to start leaves no challenge and no room behind', () => {
  const opened: Room[] = [];
  const { service, saved, presence } = duels((room) => {
    opened.push(room);
    throw new Error('no countdown');
  });
  assert.throws(() => service.startQueued({ format: 'doubles', home: alone('ana'), away: alone('beto') }), /no countdown/);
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
  assert.throws(() => service.startQueued({ format: 'doubles', home: alone('ana'), away: alone('beto') }), /disk full/);
  assert.deepEqual(saved, []);
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].phase.kind, 'waiting');
  assert.equal(presence.findRoom(rooms[0].challenge.id), undefined);
});

test('two duo parties meet as captains with their partners on their side', () => {
  const { service } = duels(() => {});
  const challenge = service.startQueued({ format: 'duo', home: { leader: trainer('ana'), partner: trainer('caro') }, away: { leader: trainer('beto'), partner: trainer('dani') } });
  assert.deepEqual(challenge.seats().map((seat) => [seat.id, seat.side, seat.team.length]), [['ana', 0, 2], ['beto', 1, 2], ['caro', 0, 2], ['dani', 1, 2]]);
  assert.throws(() => service.startQueued({ format: 'duo', home: { leader: trainer('ana'), partner: trainer('caro') }, away: alone('beto') }), /compañero/);
});

test('a duo party against the AI sits together on one side and the AI holds the other alone', () => {
  const { service } = duels(() => {});
  const challenge = service.startAgainstAi(trainer('ana'), { mode: 'team', level: 'easy', format: 'duo', partner: trainer('caro') });
  assert.deepEqual(challenge.lineup, { format: 'duo', hostPartner: { id: 'caro', name: 'caro', team: [{}, {}] }, guestPartner: null });
  assert.deepEqual(challenge.seats().map((seat) => [seat.id, seat.side]), [['ana', 0], ['ai:easy', 1], ['caro', 0]]);
  assert.throws(() => service.startAgainstAi(trainer('ana'), { mode: 'team', level: 'easy', format: 'duo' }), /compañero/);
});
