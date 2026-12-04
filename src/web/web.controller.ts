import { Controller, Get, Param, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ArenaQueries } from '../arena/application/arena-queries.js';
import { isLoopback } from '../platform/http/client-ip.js';
import { WebPages } from './application/web-pages.js';

@Controller()
export class HealthController {
  constructor(private readonly arena: ArenaQueries) {}

  @Get('healthz')
  health(@Res() res: Response) {
    res.type('text/plain; charset=utf-8').send('ok');
  }

  @Get('healthz/battles')
  battles(@Req() req: Request, @Res() res: Response) {
    if (!isLoopback(req)) return void res.status(404).type('text/plain; charset=utf-8').send('not found');
    res.type('text/plain; charset=utf-8').send(String(this.arena.busyRooms()));
  }
}

@Controller()
export class WebController {
  constructor(private readonly pages: WebPages) {}

  @Get('og/:kind/:file')
  previewImage(@Param('kind') kind: string, @Param('file') file: string, @Res() res: Response) {
    const image = this.pages.previewImage(kind, file);
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' }).send(image);
  }

  @Get(['', '*path'])
  async serve(@Req() req: Request, @Res() res: Response) {
    if (req.path.startsWith('/api/')) return void res.status(404).json({ error: 'No encontrado' });
    const version = typeof req.query.v === 'string' ? req.query.v : undefined;
    const asset = await this.pages.file(req.path, version, `${req.protocol}://${req.get('host')}`);
    if (!asset) return void res.status(404).type('text/plain; charset=utf-8').send('not found');
    res.set({ 'Content-Type': asset.type, 'Cache-Control': asset.cache }).send(asset.body);
  }
}
