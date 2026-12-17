import { Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { DeployVersion } from '../platform/http/deploy-version.js';
import { PUBLIC_DIR, SHARED_DIR, WEB_DIST_DIR } from '../shared/paths.js';
import { VARIANT_KEYS } from '../catalog/domain/trainer-sprites.js';

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.sh': 'text/x-shellscript; charset=utf-8', '.patch': 'text/x-diff; charset=utf-8' };
const CACHEABLE = new Set(['.png', '.ico']);
const recolored = (rel: string): boolean => /^anims[/\\]ui[/\\]/.test(rel) || (/^trainers[/\\]/.test(rel) && VARIANT_KEYS.has(rel.slice('trainers/'.length, -'.png'.length)));
const IMMUTABLE = 'public, max-age=31536000, immutable';

export const cacheFor = (rel: string, current: boolean): string => {
  if (/^upstream[/\\]/.test(rel)) return IMMUTABLE;
  if (/^(trainers|overworlds|tiles|animated)[/\\].+\.png$/.test(rel) && current) return IMMUTABLE;
  if (/^icons[/\\]/.test(rel) && current) return IMMUTABLE;
  if (/^(anims[/\\][^/\\]+|sfx[/\\]moves[/\\]moves|music[/\\]loops)\.json$/.test(rel) && current) return IMMUTABLE;
  return CACHEABLE.has(extname(rel)) && !recolored(rel) ? 'public, max-age=86400' : 'no-cache';
};

const VERSIONED = new Set(['.html', '.js', '.webmanifest']);

const HASHED_BUILD = join(WEB_DIST_DIR, 'assets');

const candidatesFor = (rel: string): string[] => {
  const sharedModule = /^shared[/\\]([\w-]+\.js)$/.exec(rel)?.[1];
  if (sharedModule) return [join(SHARED_DIR, sharedModule)];
  const file = rel || 'index.html';
  return [join(WEB_DIST_DIR, file), join(PUBLIC_DIR, file)];
};

export interface Asset {
  body: Buffer | string;
  type: string;
  cache: string;
}

@Injectable()
export class WebAssets {
  constructor(private readonly deployVersion: DeployVersion) {}

  async read(path: string, version?: string): Promise<Asset | null> {
    const rel = normalize(path).replace(/^([/\\])+/, '');
    if (rel.includes('..')) return null;
    for (const file of candidatesFor(rel)) {
      const body = await readFile(file).catch(() => null);
      if (body) return this.asset(rel, file, body, version);
    }
    return null;
  }

  private asset(rel: string, file: string, raw: Buffer, version: string | undefined): Asset {
    const type = MIME[extname(file)] || 'application/octet-stream';
    if (file.startsWith(HASHED_BUILD + sep)) return { body: raw, type, cache: IMMUTABLE };
    const body = VERSIONED.has(extname(file)) ? raw.toString('utf8').replaceAll('?v=dev', `?v=${this.deployVersion.value}`) : raw;
    return { body, type, cache: cacheFor(rel, version === this.deployVersion.value) };
  }
}
