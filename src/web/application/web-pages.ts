import { Injectable } from '@nestjs/common';
import { ArenaQueries } from '../../arena/application/arena-queries.js';
import { AppConfig } from '../../platform/config/app-config.js';
import { notFound } from '../../shared/domain/errors.js';
import { cardVersion, duelPreview, tournamentPreview, withLinkPreview, type LinkPreview } from '../link-preview.js';
import { CARD_HEIGHT, CARD_WIDTH } from '../preview-card.js';
import { PreviewImages } from '../preview-images.js';
import { WebAssets, type Asset } from '../web-assets.js';

const APP_PAGES = new Set(['/', '/equipo', '/coleccion', '/pokedex', '/stats', '/perfil', '/tienda', '/reciclaje', '/torre', '/ayuda', '/auth/github/callback']);
const SHARE_LINK = /^\/([bt]|entrenador|cola)\/[A-Za-z0-9_-]{4,20}$/;
const PREVIEWED_LINK = /^\/([bt])\/([A-Za-z0-9_-]{4,20})$/;
const PREVIEW_IMAGE_FILE = /^([A-Za-z0-9_-]{4,20})\.png$/;
const FALLBACK_IMAGE = { path: '/icons/token-ball-512.png', type: 'image/png', width: 512, height: 512 };

type PreviewKind = 'b' | 't';

const isPreviewKind = (kind: string | undefined): kind is PreviewKind => kind === 'b' || kind === 't';

@Injectable()
export class WebPages {
  constructor(
    private readonly assets: WebAssets,
    private readonly arena: ArenaQueries,
    private readonly images: PreviewImages,
    private readonly config: AppConfig,
  ) {}

  previewImage(kind: string, file: string): Buffer {
    const id = PREVIEW_IMAGE_FILE.exec(file)?.[1];
    const card = isPreviewKind(kind) && id ? this.preview(kind, id)?.card : null;
    if (!card) throw notFound('not found');
    return this.images.render(card);
  }

  async file(path: string, version: string | undefined, requestOrigin: string): Promise<Asset | null> {
    const page = APP_PAGES.has(path) || SHARE_LINK.test(path);
    const asset = await this.assets.read(page ? 'index.html' : path, version);
    if (!asset || !page) return asset;
    return { ...asset, body: this.withPreview(String(asset.body), path, requestOrigin) };
  }

  private preview(kind: PreviewKind, id: string): LinkPreview | null {
    if (kind === 'b') {
      const duel = this.arena.sharedDuel(id);
      return duel && duelPreview(duel);
    }
    const tournament = this.arena.sharedTournament(id);
    return tournament && tournamentPreview(tournament);
  }

  private withPreview(html: string, path: string, requestOrigin: string): string {
    const [, kind, id] = PREVIEWED_LINK.exec(path) ?? [];
    const preview = isPreviewKind(kind) && id ? this.preview(kind, id) : null;
    if (!preview) return html;
    const origin = this.config.publicOrigin || requestOrigin;
    const image = preview.card
      ? { url: `${origin}/og/${kind}/${id}.png?v=${cardVersion(preview.card)}`, type: 'image/png', width: CARD_WIDTH, height: CARD_HEIGHT }
      : { url: `${origin}${FALLBACK_IMAGE.path}`, type: FALLBACK_IMAGE.type, width: FALLBACK_IMAGE.width, height: FALLBACK_IMAGE.height };
    return withLinkPreview(html, preview, `${origin}${path}`, image);
  }
}
