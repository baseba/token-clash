import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PROJECT_ROOT, PUBLIC_DIR, SHARED_DIR, WEB_DIST_DIR } from '../../shared/paths.js';

const GENERATED = ['trainers', 'overworlds', 'tiles', 'animated'];
const ICONS = 'icons';
const ANIMS = 'anims';
const SOUND_MANIFESTS = [join('sfx', 'moves', 'moves.json'), join('music', 'loops.json')];

export function versionedFiles(): string[] {
  const code = readdirSync(PUBLIC_DIR).filter((f) => /\.(js|css|html|svg|webmanifest)$/.test(f));
  const icons = readdirSync(join(PUBLIC_DIR, ICONS)).map((f) => join(ICONS, f));
  const manifests = readdirSync(join(PUBLIC_DIR, 'upstream')).map((f) => join('upstream', f));
  const generated = GENERATED.flatMap((dir) => (existsSync(join(PUBLIC_DIR, dir)) ? readdirSync(join(PUBLIC_DIR, dir)).filter((f) => f.endsWith('.png')).map((f) => join(dir, f)) : []));
  const anims = existsSync(join(PUBLIC_DIR, ANIMS)) ? readdirSync(join(PUBLIC_DIR, ANIMS)).filter((f) => f.endsWith('.json')).map((f) => join(ANIMS, f)) : [];
  const soundManifests = SOUND_MANIFESTS.filter((file) => existsSync(join(PUBLIC_DIR, file)));
  const publicFiles = [...code, ...icons, ...manifests, ...generated, ...anims, ...soundManifests].map((file) => join(PUBLIC_DIR, file));
  const sharedModules = readdirSync(SHARED_DIR).filter((f) => f.endsWith('.js')).map((f) => join(SHARED_DIR, f));
  const webBuild = existsSync(WEB_DIST_DIR) ? readdirSync(WEB_DIST_DIR, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)) : [];
  return [...publicFiles, ...sharedModules, ...webBuild].sort();
}

@Injectable()
export class DeployVersion {
  readonly value: string = (() => {
    const hash = createHash('sha256');
    for (const file of versionedFiles()) hash.update(relative(PROJECT_ROOT, file)).update(readFileSync(file));
    return hash.digest('hex').slice(0, 10);
  })();
}
