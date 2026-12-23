import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { RateLimit } from '../../platform/http/rate-limit.guard.js';
import type { Trainer } from '../../trainers/domain/trainer.js';
import { Authenticated, CurrentTrainer, MaybeAuthenticated } from '../../trainers/interface/session.guard.js';
import { ArenaQueries } from '../application/arena-queries.js';
import { ArenaViews } from '../application/arena-views.js';
import { ChallengesService } from '../application/challenges.service.js';
import { LobbyService } from '../application/lobby.service.js';
import { HistoryQueryDto } from './dto/history-query.dto.js';
import { NewChallengeDto } from './dto/new-challenge.dto.js';

const NO_SESSION = 'Primero importa tu equipo.';
const ROOM_ID = /^[A-Za-z0-9_-]{4,20}$/;

@Controller('api')
export class ChallengesController {
  constructor(
    private readonly challenges: ChallengesService,
    private readonly lobby: LobbyService,
    private readonly views: ArenaViews,
    private readonly queries: ArenaQueries,
  ) {}

  @Post('challenges')
  @HttpCode(200)
  @RateLimit({ bucket: 'challenge', by: 'trainer', max: 30, windowMs: 10 * 60_000, message: 'Demasiados desafíos, espera unos minutos.' })
  @Authenticated(NO_SESSION)
  create(@CurrentTrainer() trainer: Trainer, @Body({ schema: NewChallengeDto }) body: NewChallengeDto) {
    const { challenge, joined } = this.challenges.create(trainer, body);
    return { challenge: this.views.challenge(challenge, trainer.id), ...(joined ? { joined } : {}) };
  }

  @Get('challenges/:id')
  @MaybeAuthenticated()
  get(@CurrentTrainer() trainer: Trainer | undefined, @Param('id') id: string) {
    return { challenge: this.views.challenge(this.challenges.find(checked(id)), trainer?.id) };
  }

  @Delete('challenges/:id')
  @MaybeAuthenticated()
  close(@CurrentTrainer() trainer: Trainer | undefined, @Param('id') id: string) {
    return { challenge: this.views.challenge(this.challenges.close(trainer, checked(id)), trainer?.id) };
  }

  @Post('challenges/:id/accept')
  @HttpCode(200)
  @Authenticated(NO_SESSION)
  accept(@CurrentTrainer() trainer: Trainer, @Param('id') id: string) {
    return { challenge: this.views.challenge(this.challenges.accept(trainer, checked(id)), trainer.id) };
  }

  @Get('rooms')
  @MaybeAuthenticated()
  rooms(@CurrentTrainer() trainer: Trainer | undefined) {
    return { rooms: this.lobby.list(trainer?.id ?? null) };
  }

  @Get('me/rooms')
  @Authenticated()
  seated(@CurrentTrainer() trainer: Trainer) {
    return { rooms: this.queries.roomsOf(trainer.id) };
  }

  @Get('me/challenges')
  @Authenticated()
  mine(@CurrentTrainer() trainer: Trainer, @Query({ schema: HistoryQueryDto }) page: HistoryQueryDto) {
    return this.challenges.history(trainer, page);
  }
}

function checked(id: string): string {
  return ROOM_ID.test(id) ? id : '\u0000';
}
