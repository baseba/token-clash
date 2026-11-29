import type * as BackgroundsModule from '../public/backgrounds.js';
import type * as BallFxModule from '../public/ball-fx.js';
import type * as BattleAnimsModule from '../shared/battle-anims.js';
import type * as CreatureModule from '../shared/creature.js';
import type * as FxModule from '../public/fx.js';
import type * as GlyphsModule from '../public/glyphs.js';
import type * as MusicModule from '../shared/music.js';
import type * as NaturesModule from '../shared/natures.js';
import type * as NotifyModule from '../public/notify.js';
import type * as OverworldModule from '../public/overworld.js';
import type * as RadioModule from '../shared/radio.js';
import type * as RadioStationModule from '../public/radio-station.js';
import type * as SavestoreModule from '../public/savestore.js';
import type * as ShareMessageModule from '../public/share-message.js';
import type * as ShopModule from '../shared/shop.js';
import type * as StatFormulaModule from '../shared/stat-formula.js';
import type * as TowerCastModule from '../shared/tower-cast.js';
import type * as TowerMapModule from '../public/tower-map.js';
import type * as TrainerSpritesModule from '../shared/trainer-sprites.js';
import type * as TypesModule from '../shared/types.js';
import type * as UpstreamModule from '../shared/upstream.js';

const versionedModule = document.querySelector<HTMLLinkElement>('link[rel="modulepreload"][href^="/shared/creature.js"]');
if (!versionedModule) throw new Error('index.html no precarga /shared/creature.js');
const deployQuery = new URL(versionedModule.href).search;

export const served = (path: string): string => `${path}${deployQuery}`;

const importServed = <Module>(path: string): Promise<Module> => import(served(path));

export const [backgrounds, ballFx, battleAnims, creature, fx, glyphs, music, natures, notify, overworld, radio, radioStation, savestore, shareMessage, shop, statFormula, towerCast, towerMap, trainerSprites, types, upstream] = await Promise.all([
  importServed<typeof BackgroundsModule>('/backgrounds.js'),
  importServed<typeof BallFxModule>('/ball-fx.js'),
  importServed<typeof BattleAnimsModule>('/shared/battle-anims.js'),
  importServed<typeof CreatureModule>('/shared/creature.js'),
  importServed<typeof FxModule>('/fx.js'),
  importServed<typeof GlyphsModule>('/glyphs.js'),
  importServed<typeof MusicModule>('/shared/music.js'),
  importServed<typeof NaturesModule>('/shared/natures.js'),
  importServed<typeof NotifyModule>('/notify.js'),
  importServed<typeof OverworldModule>('/overworld.js'),
  importServed<typeof RadioModule>('/shared/radio.js'),
  importServed<typeof RadioStationModule>('/radio-station.js'),
  importServed<typeof SavestoreModule>('/savestore.js'),
  importServed<typeof ShareMessageModule>('/share-message.js'),
  importServed<typeof ShopModule>('/shared/shop.js'),
  importServed<typeof StatFormulaModule>('/shared/stat-formula.js'),
  importServed<typeof TowerCastModule>('/shared/tower-cast.js'),
  importServed<typeof TowerMapModule>('/tower-map.js'),
  importServed<typeof TrainerSpritesModule>('/shared/trainer-sprites.js'),
  importServed<typeof TypesModule>('/shared/types.js'),
  importServed<typeof UpstreamModule>('/shared/upstream.js'),
]);
