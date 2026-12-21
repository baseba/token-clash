import { For, onCleanup } from 'solid-js';
import { Glyph } from '../../ui/Glyph.tsx';
import { Sprite } from '../../mon/Sprite.tsx';
import { AccessCard } from '../../auth/AccessCard.tsx';
import { HELP_LINKS } from '../../lib/help.ts';
import type { SpriteView } from '../../api/mon.ts';
import { InstallNudge } from './InstallNudge.tsx';

const DEMO_MONS: SpriteView[] = ['4', '7', '1'].map((sprite) => ({ sprite, shiny: false, rarity: 'rare' }));

function FreshStartLink() {
  return (
    <a class="btn ghost" href={HELP_LINKS.pokeTokenBar} data-link="">
      <Glyph name="sparkle" /> ¿Aún no tienes PokeTokenBar? Parte de cero
    </a>
  );
}

let mountedLandings = 0;

export function Landing() {
  mountedLandings += 1;
  document.body.classList.add('signed-out');
  document.title = 'Token Clash';
  onCleanup(() => {
    mountedLandings = Math.max(0, mountedLandings - 1);
    if (mountedLandings === 0) document.body.classList.remove('signed-out');
  });
  return (
    <>
      <InstallNudge />
      <div class="hero">
        <div>
          <h1>Tus tokens criaron Pokémon. Ahora a pelear.</h1>
          <p class="lead">Sube el save de PokeTokenBar, arma tu equipo y desafía a otro jugador con un link, o pelea contra la IA. Cada especie pelea con su tipo real, sus golpes y stats según el nivel que le diste a punta de tokens.</p>
          <div class="hero-mons">
            <For each={DEMO_MONS}>
              {(mon) => (
                <div>
                  <Sprite mon={mon} />
                </div>
              )}
            </For>
          </div>
          <FreshStartLink />
        </div>
        <AccessCard />
      </div>
    </>
  );
}
