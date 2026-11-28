import { api } from '../../api/client.ts';
import { trainerLabel } from '../../lib/trainers.ts';
import { glyphs } from '../../served.ts';
import type { Me } from '../../state/session.ts';
import { storage } from '../../state/storage.ts';
import { toast } from '../../state/toast.ts';

interface TrainerSprite {
  key: string;
  group: string;
  unlocked: boolean;
}

const SHOWN_NAMES = 3;

export async function announceUnlocks(user: Me): Promise<void> {
  let sprites: TrainerSprite[];
  try {
    sprites = (await api<{ sprites: TrainerSprite[] }>('/api/me/achievements')).sprites;
  } catch {
    return;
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
}
