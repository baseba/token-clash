import { createMemo, createSignal, onCleanup } from 'solid-js';
import { Glyph } from '../ui/Glyph.tsx';
import { music, notifier } from '../state/audio.ts';
import { RadioDialog } from './RadioDialog.tsx';

type Channel = 'music' | 'sfx';

const NOTIFY_TIP = 'Te avisa cuando se llena tu sala, cuando solo faltas tú por estar listo y cuando te toca en una pelea, si estás en otra pestaña.';
const NOTIFY_NOTES: Record<string, string> = {
  denied: 'El navegador bloqueó los avisos: solo parpadeará la pestaña.',
  unsupported: 'Este navegador no tiene avisos: solo parpadeará la pestaña.',
};

interface Mix {
  muted: boolean;
  volumes: Record<Channel, number>;
}

interface Alerts {
  enabled: boolean;
  permission: string;
}

const currentMix = (): Mix => ({ muted: music.muted, volumes: { music: music.volume('music'), sfx: music.volume('sfx') } });
const currentAlerts = (): Alerts => ({ enabled: notifier.enabled, permission: notifier.permission() });

export function SoundBar() {
  const [open, setOpen] = createSignal(false);
  const [mix, setMix] = createSignal<Mix>(currentMix());
  const [alerts, setAlerts] = createSignal<Alerts>(currentAlerts());
  const muted = createMemo(() => mix().muted);
  const volumes = () => mix().volumes;
  const notifying = createMemo(() => alerts().enabled);
  const permission = createMemo(() => alerts().permission);
  const silent = () => muted() || (volumes().music === 0 && volumes().sfx === 0);
  const notifyNote = () => (notifying() ? (NOTIFY_NOTES[permission()] ?? '') : '');
  let toggle!: HTMLButtonElement;
  let panel!: HTMLDivElement;

  const mute = (on: boolean) => {
    music.setMuted(on);
    setMix(currentMix());
  };
  const setVolume = (channel: Channel, percent: number) => {
    music.setVolume(channel, percent / 100);
    if (music.muted && percent > 0) mute(false);
    setMix(currentMix());
  };
  const notify = async (on: boolean) => {
    await notifier.setEnabled(on);
    setAlerts(currentAlerts());
  };

  const closeOutside = (event: MouseEvent) => {
    const target = event.target as Node;
    if (!toggle.contains(target) && !panel.contains(target)) setOpen(false);
  };
  const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
  document.addEventListener('click', closeOutside);
  document.addEventListener('keydown', closeOnEscape);
  onCleanup(() => {
    document.removeEventListener('click', closeOutside);
    document.removeEventListener('keydown', closeOnEscape);
  });

  const channel = (kind: Channel, label: string, icon: string) => (
    <label class="mix-row">
      <span class="mix-label">
        <Glyph name={icon} /> {label}
      </span>
      <input type="range" min="0" max="100" value={Math.round(volumes()[kind] * 100)} disabled={muted()} aria-label={`Volumen de ${label.toLowerCase()}`} onInput={(event) => setVolume(kind, Number(event.currentTarget.value))} />
      <span class="mix-value">{Math.round(volumes()[kind] * 100)}%</span>
    </label>
  );

  return (
    <div id="sound">
      <RadioDialog />
      <button ref={toggle} class="sound-btn" type="button" data-sfx="none" aria-label="Mezclador de sonido" aria-haspopup="true" aria-expanded={open() ? 'true' : 'false'} onClick={() => setOpen(!open())}>
        <Glyph name={silent() ? 'mute' : 'sound'} />
      </button>
      <div ref={panel} class="mixer" hidden={!open()} role="group" aria-label="Mezclador de sonido">
        <b class="mix-title">Sonido</b>
        {channel('music', 'Música de fondo', 'note')}
        {channel('sfx', 'Combate', 'burst')}
        <label class="mix-mute">
          <input type="checkbox" checked={muted()} onChange={(event) => mute(event.currentTarget.checked)} /> Silenciar todo
        </label>
        <label class="mix-mute" data-tip={NOTIFY_TIP}>
          <input type="checkbox" checked={notifying()} onChange={(event) => void notify(event.currentTarget.checked)} /> <Glyph name="bell" /> Avisos
        </label>
        <p class="muted small" hidden={!notifyNote()}>
          {notifyNote()}
        </p>
      </div>
    </div>
  );
}
