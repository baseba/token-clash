import { Injectable } from '@nestjs/common';
import { ArenaQueries } from '../../arena/application/arena-queries.js';
import { DeployVersion } from '../../platform/http/deploy-version.js';
import { now } from '../../shared/domain/clock.js';
import { notFound } from '../../shared/domain/errors.js';
import { TrainersService } from '../../trainers/application/trainers.service.js';
import { serverStats } from './server-stats.js';
import { trainerDirectory, trainerProfile, type ProfileSource } from './trainer-profile.js';

const byId = <T extends { id: string }>(list: readonly T[]) => Object.fromEntries(list.map((item) => [item.id, item]));

@Injectable()
export class StatsService {
  private readonly startedAt = now();

  constructor(
    private readonly trainers: TrainersService,
    private readonly arena: ArenaQueries,
    private readonly deployVersion: DeployVersion,
  ) {}

  server() {
    return { ...serverStats(this.source()), live: { battles: this.arena.liveBattles(), startedAt: this.startedAt, version: this.deployVersion.value } };
  }

  directory() {
    return trainerDirectory(this.trainers.all());
  }

  trainer(id: string) {
    const profile = trainerProfile(this.source(), id);
    if (!profile) throw notFound('Ese entrenador no existe.');
    return profile;
  }

  private source(): ProfileSource {
    return { trainers: byId(this.trainers.all()), challenges: byId(this.arena.allChallenges()), tournaments: byId(this.arena.allTournaments()) };
  }
}
