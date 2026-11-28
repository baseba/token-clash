import { createSignal } from 'solid-js';
import { creature } from '../served.ts';

const [spritesReady, setSpritesReady] = createSignal(creature.spritesLoaded());
let loading: Promise<void> | null = null;

export { spritesReady };

export function loadSprites(): Promise<void> {
  if (creature.spritesLoaded()) return Promise.resolve();
  const pending =
    loading ??
    creature
      .loadSprites()
      .then(() => {
        setSpritesReady(creature.spritesLoaded());
      })
      .finally(() => (loading = null));
  loading = pending;
  return pending;
}
