import { api } from '../../api/client.ts';
import { glyphs, type shop } from '../../served.ts';
import type { Me } from '../../auth/session.ts';
import { storage } from '../../state/storage.ts';
import { toast } from '../../state/toast.ts';
import { trainerLabel } from '../../trainer/trainers.ts';

export type ShopRarity = keyof typeof shop.RARITIES;

export interface Goal {
  text: string;
  have: number;
  need: number;
  hint?: string;
}

export interface TrainerProgress {
  key: string;
  group: string;
  rarity?: ShopRarity | null;
  title?: string | null;
  unlocked: boolean;
  goals?: Goal[];
  ways?: Goal[][];
}

const SHOWN_NAMES = 3;

export async function loadAchievements(user: Me): Promise<TrainerProgress[] | null> {
  let sprites: TrainerProgress[];
  try {
    sprites = (await api<{ sprites: TrainerProgress[] }>('/api/me/achievements')).sprites;
  } catch {
    return null;
  }
  const storeKey = `tc_unlocked_${user.id}`;
  const unlocked = sprites.filter((sprite) => sprite.unlocked && sprite.group !== 'starter').map((sprite) => sprite.key);
  const known = storage.getItem(storeKey);
  if (known !== null) {
    const before = new Set(known.split(',').filter(Boolean));
    const fresh = unlocked.filter((key) => !before.has(key));
    const more = fresh.length > SHOWN_NAMES ? ` y ${fresh.length - SHOWN_NAMES} más` : '';
    if (fresh.length) toast([glyphs.glyph('unlock'), ` Desbloqueaste a ${fresh.slice(0, SHOWN_NAMES).map(trainerLabel).join(', ')}${more}. Elígelo en tu perfil.`]);
  }
  storage.setItem(storeKey, unlocked.join(','));
  return sprites;
}
