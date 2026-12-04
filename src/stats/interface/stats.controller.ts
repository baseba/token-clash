import { Controller, Get, Param } from '@nestjs/common';
import { StatsService } from '../application/stats.service.js';

@Controller('api/stats')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get()
  server() {
    return this.stats.server();
  }

  @Get('trainers')
  directory() {
    return { trainers: this.stats.directory() };
  }

  @Get('trainers/:id')
  trainer(@Param('id') id: string) {
    return { trainer: this.stats.trainer(id) };
  }
}
