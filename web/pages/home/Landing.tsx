import { createSignal, For, onCleanup } from 'solid-js';
import { Glyph } from '../../components/Glyph.tsx';
import { Sprite } from '../../components/Sprite.tsx';
import { AccessCard } from '../../components/auth/AccessCard.tsx';
import { PokeTokenBarInstallRow, XcodeToolsStep } from '../../components/PokeTokenBarInstall.tsx';
import type { SpriteView } from '../../lib/mon.ts';
import { InstallNudge } from './InstallNudge.tsx';

const DEMO_MONS: SpriteView[] = ['4', '7', '1'].map((sprite) => ({ sprite, shiny: false, rarity: 'rare' }));

function FreshStartCard() {
  return (
    <div class="card">
      <h2>Parte de cero con PokeTokenBar</h2>
      <p>PokeTokenBar vive en la barra de menú de tu Mac: cada token que gastas en Claude Code, Codex y otras herramientas de IA incuba un huevo y hace crecer a su Pokémon. La versión de Token Clash cría las nueve generaciones, de Kanto a Paldea, animadas como aquí.</p>
      <ol class="steps">
        <XcodeToolsStep />
        <li>Pega esto en la Terminal. Baja PokeTokenBar 2.5.7, le aplica el parche de Token Clash, lo compila y lo deja en Aplicaciones en unos minutos:</li>
      </ol>
      <PokeTokenBarInstallRow />
      <ol class="steps" start="3">
        <li>Sigue trabajando como siempre: tu primer huevo eclosiona a los 5 M de tokens.</li>
        <li>Cuando tengas tus primeros Pokémon, vuelve aquí y crea tu cuenta con el save y una contraseña.</li>
        <li>En PokeTokenBar → Ajustes → Token Clash, inicia sesión: desde ahí tu save se sube solo.</li>
      </ol>
    </div>
  );
}

function FreshStartToggle() {
  const [open, setOpen] = createSignal(false);
  return (
    <div>
      <button class="btn ghost" type="button" aria-expanded={open() ? 'true' : 'false'} onClick={() => setOpen(!open())}>
        <Glyph name="sparkle" /> ¿Aún no tienes PokeTokenBar? Parte de cero
      </button>
      <div class="fresh-start" hidden={!open()}>
        <FreshStartCard />
      </div>
    </div>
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
          <FreshStartToggle />
        </div>
        <AccessCard />
      </div>
    </>
  );
}
