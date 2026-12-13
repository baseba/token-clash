import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LoggerService } from '@nestjs/common';
import { count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { type Bracket, Tournament, type TournamentState } from '../arena/domain/tournament.js';
import { challengeToDomain, challengeToRow, tournamentToRows } from '../arena/infrastructure/arena.mapper.js';
import { type ChallengeRow, challenges, tournamentMatches, tournaments, tournamentSeats } from '../arena/infrastructure/arena.schema.js';
import type { Database } from '../platform/database/database.js';
import { appMeta } from '../platform/database/meta.schema.js';
import { Trainer, type TrainerState } from '../trainers/domain/trainer.js';
import { entryToRow, toRow } from '../trainers/infrastructure/trainer.mapper.js';
import { rosterEntries, trainers } from '../trainers/infrastructure/trainer.schema.js';

export const LEGACY_FILE = 'db.json';
const META_KEY = 'legacy_json_import';

type LegacyChallenge = Pick<ChallengeRow, 'id' | 'status' | 'hostId' | 'hostName' | 'hostTeam' | 'createdAt'> & { [Column in keyof ChallengeRow]?: ChallengeRow[Column] } & { match?: number };

const rowsOf = <Row>(shape: z.ZodType) => z.record(z.string(), z.custom<Row>((row) => shape.safeParse(row).success)).optional();
const LegacyTrainer = z.looseObject({ id: z.string(), name: z.string(), tokenHash: z.string(), createdAt: z.number(), roster: z.array(z.looseObject({ id: z.string() })).optional() });
const LegacyChallengeRow = z.looseObject({ id: z.string(), status: z.string(), hostId: z.string(), hostName: z.string(), createdAt: z.number() });
const LegacyTournament = z.looseObject({ id: z.string(), hostId: z.string(), mode: z.string(), size: z.number(), visibility: z.string(), status: z.string(), createdAt: z.number(), seats: z.array(z.looseObject({ id: z.string(), name: z.string() })) });
const LegacyDb = z.object({ trainers: rowsOf<TrainerState>(LegacyTrainer), challenges: rowsOf<LegacyChallenge>(LegacyChallengeRow), tournaments: rowsOf<TournamentState>(LegacyTournament) });

const LegacySeats = z.object({ a: z.number().nullable(), b: z.number().nullable() }).transform(({ a, b }) => ({ seatA: a, seatB: b }));

const namedSeats = (bracket: Bracket): Bracket => bracket.map((round) => round.map((match) => ({ ...match, ...LegacySeats.parse(match) })));

function withNamedSeats<State extends TournamentState>(tournament: State): State {
  const singles = { ...tournament, format: tournament.format ?? 'singles' };
  if (!singles.bracket) return singles;
  return { ...singles, bracket: namedSeats(singles.bracket) };
}

const ABSENT_COLUMNS = { levelCap: null, ai: null, aiOnly: null, guestId: null, guestName: null, guestTeam: null, tournamentId: null, round: null, winnerId: null, turns: null, final: null, finishedAt: null, staging: null, format: null, partners: null };

const rowOf = ({ match, ...challenge }: LegacyChallenge): ChallengeRow => ({ ...ABSENT_COLUMNS, ...challenge, mode: challenge.mode ?? 'team', visibility: challenge.visibility ?? 'private', matchIndex: match ?? null });

export interface LegacyImportResult {
  imported: boolean;
  reason: string;
  trainers?: number;
  pokemon?: number;
  challenges?: number;
  tournaments?: number;
}

const chunks = <T>(list: T[], size = 100) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

export function importLegacyJson(db: Database, dataDir: string, log?: Pick<LoggerService, 'log' | 'warn'>): LegacyImportResult {
  const done = db.select().from(appMeta).where(eq(appMeta.key, META_KEY)).get();
  if (done) return { imported: false, reason: 'already-imported' };

  const file = join(dataDir, LEGACY_FILE);
  const mark = (value: object) => db.insert(appMeta).values({ key: META_KEY, value: { ...value, at: Date.now() } }).run();

  if (!existsSync(file)) {
    mark({ result: 'no-file' });
    return { imported: false, reason: 'no-file' };
  }
  const [{ trainerCount }] = db.select({ trainerCount: count() }).from(trainers).all();
  if (trainerCount > 0) {
    log?.warn(`Hay ${LEGACY_FILE} pero la base ya tiene datos: no lo importo.`);
    mark({ result: 'skipped-db-not-empty' });
    return { imported: false, reason: 'db-not-empty' };
  }

  const legacy = LegacyDb.parse(JSON.parse(readFileSync(file, 'utf8')));
  const ts = Object.values(legacy.trainers ?? {}).map((t) => Trainer.restore(t));
  const cs = Object.values(legacy.challenges ?? {}).map((c) => challengeToDomain(rowOf(c)));
  const tours = Object.values(legacy.tournaments ?? {}).map((t) => Tournament.restore(withNamedSeats(t)));
  const entries = ts.flatMap((t) => (t.roster ?? []).map((e, i) => entryToRow(t.id, e, i)));

  db.transaction((tx) => {
    for (const rows of chunks(ts.map(toRow))) tx.insert(trainers).values(rows).run();
    for (const rows of chunks(entries)) tx.insert(rosterEntries).values(rows).run();
    for (const rows of chunks(cs.map(challengeToRow))) tx.insert(challenges).values(rows).run();
    for (const tournament of tours) {
      const rows = tournamentToRows(tournament);
      tx.insert(tournaments).values(rows.tournament).run();
      if (rows.seats.length) tx.insert(tournamentSeats).values(rows.seats).run();
      if (rows.matches.length) tx.insert(tournamentMatches).values(rows.matches).run();
    }
    tx.insert(appMeta).values({ key: META_KEY, value: { result: 'imported', file, trainers: ts.length, pokemon: entries.length, challenges: cs.length, tournaments: tours.length, at: Date.now() } }).run();
  });

  const result = { imported: true, reason: 'imported', trainers: ts.length, pokemon: entries.length, challenges: cs.length, tournaments: tours.length };
  log?.log(`Importé ${LEGACY_FILE}: ${result.trainers} entrenadores, ${result.pokemon} Pokémon, ${result.challenges} desafíos y ${result.tournaments} torneos. El archivo queda como respaldo.`);
  return result;
}
