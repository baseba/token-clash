import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { RateLimit } from '../../platform/http/rate-limit.guard.js';
import type { Trainer } from '../../trainers/domain/trainer.js';
import { Authenticated, CurrentTrainer } from '../../trainers/interface/session.guard.js';
import { QueueService } from '../application/queue.service.js';
import { NewPartyDto } from './dto/new-party.dto.js';

@Controller('api')
export class PartiesController {
  constructor(private readonly queue: QueueService) {}

  @Post('parties')
  @HttpCode(200)
  @RateLimit({ bucket: 'party', by: 'trainer', max: 30, windowMs: 10 * 60_000, message: 'Demasiadas búsquedas, espera unos minutos.' })
  @Authenticated('Primero importa tu equipo.')
  open(@CurrentTrainer() trainer: Trainer, @Body({ schema: NewPartyDto }) body: NewPartyDto) {
    return { party: this.queue.open(trainer, body) };
  }
}
