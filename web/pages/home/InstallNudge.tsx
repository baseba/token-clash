import { createSignal, Show, untrack } from 'solid-js';
import { Glyph } from '../../components/Glyph.tsx';
import { isPhone } from '../../components/auth/PhoneSaveNote.tsx';
import { served } from '../../served.ts';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const [installPrompt, setInstallPrompt] = createSignal<InstallPrompt | null>(null);
const [nudgeClosed, setNudgeClosed] = createSignal(false);

addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  setInstallPrompt(event as InstallPrompt);
});
addEventListener('appinstalled', () => setNudgeClosed(true));

const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isAppleMobile = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const installNudgeWanted = (): boolean => isPhone() && !isInstalled() && !nudgeClosed();

export function InstallNudge() {
  const [accepted, setAccepted] = createSignal(false);
  const wanted = untrack(installNudgeWanted);
  const install = async (prompt: InstallPrompt) => {
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setInstallPrompt(null);
    if (outcome === 'accepted') setAccepted(true);
  };
  return (
    <Show when={wanted && !nudgeClosed() && !accepted()}>
      <section class="card install-nudge">
        <img class="install-icon" src={served('/icons/token-ball-192.png')} alt="" />
        <div class="install-text">
          <b>Instala Token Clash</b>
          <small>Ábrela desde tu pantalla de inicio, a pantalla completa y sin la barra del navegador.</small>
          <Show
            when={installPrompt()}
            fallback={
              <Show
                when={isAppleMobile()}
                fallback={
                  <p class="install-how">
                    Abre el menú <b>⋮</b> del navegador y elige <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.
                  </p>
                }
              >
                <p class="install-how">
                  En Safari toca <b>Compartir</b> y luego <b>Agregar a inicio</b>.
                </p>
              </Show>
            }
          >
            {(prompt) => (
              <button class="btn primary sm" type="button" onClick={() => install(prompt())}>
                <Glyph name="download" /> Instalar
              </button>
            )}
          </Show>
        </div>
        <button class="install-close" type="button" aria-label="Ahora no" onClick={() => setNudgeClosed(true)}>
          ✕
        </button>
      </section>
    </Show>
  );
}
