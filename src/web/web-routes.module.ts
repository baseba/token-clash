import { Module } from '@nestjs/common';
import { ArenaModule } from '../arena/arena.module.js';
import { WebPages } from './application/web-pages.js';
import { HealthController, WebController } from './web.controller.js';
import { PreviewImages } from './preview-images.js';
import { WebModule } from './web.module.js';

@Module({ imports: [WebModule, ArenaModule], controllers: [HealthController, WebController], providers: [PreviewImages, WebPages] })
export class WebRoutesModule {}
