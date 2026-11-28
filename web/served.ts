import type * as GlyphsModule from '../public/glyphs.js';
import type * as MusicModule from '../shared/music.js';
import type * as NotifyModule from '../public/notify.js';
import type * as RadioModule from '../shared/radio.js';
import type * as RadioStationModule from '../public/radio-station.js';
import type * as TrainerSpritesModule from '../shared/trainer-sprites.js';

const legacyEntry = document.querySelector<HTMLLinkElement>('link[rel="modulepreload"][href^="/app.js"]');
if (!legacyEntry) throw new Error('index.html no precarga /app.js');
const deployQuery = new URL(legacyEntry.href).search;

export const served = (path: string): string => `${path}${deployQuery}`;

export const importServed = <Module>(path: string): Promise<Module> => import(served(path));

export const [glyphs, music, notify, radio, radioStation, trainerSprites] = await Promise.all([
  importServed<typeof GlyphsModule>('/glyphs.js'),
  importServed<typeof MusicModule>('/shared/music.js'),
  importServed<typeof NotifyModule>('/notify.js'),
  importServed<typeof RadioModule>('/shared/radio.js'),
  importServed<typeof RadioStationModule>('/radio-station.js'),
  importServed<typeof TrainerSpritesModule>('/shared/trainer-sprites.js'),
]);
