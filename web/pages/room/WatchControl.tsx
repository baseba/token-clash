import { createSignal } from 'solid-js';
import { Glyph } from '../../ui/Glyph.tsx';
import { toast } from '../../state/toast.ts';

const OFFLINE = 'Sin conexión con la sala: vuelve a intentarlo en un momento.';

export interface WatchState {
  open: () => boolean;
  asked: () => boolean;
  toggle: () => void;
  set: (open: boolean) => void;
}

export function createWatchState(request: (open: boolean) => boolean): WatchState {
  const [open, setOpen] = createSignal(false);
  const [asked, setAsked] = createSignal(false);
  return {
    open,
    asked,
    toggle() {
      const sent = request(!open());
      setAsked(sent);
      if (!sent) toast(OFFLINE);
    },
    set(next) {
      setOpen(next);
      setAsked(false);
    },
  };
}

export function WatchControl(props: { watch: WatchState }) {
  const label = () => (props.watch.open() ? 'Espectadores habilitados' : 'Habilitar espectadores');
  return (
    <span class="watch-control">
      <button
        type="button"
        class={`btn sm ghost watch-btn${props.watch.open() ? ' watch-on' : ''}`}
        aria-pressed={props.watch.open() ? 'true' : 'false'}
        disabled={props.watch.asked()}
        data-tip={props.watch.open() ? 'Tu pelea aparece en Juegos en vivo. Tócalo para sacarla.' : 'Deja que tu pelea aparezca en Juegos en vivo para que otros entren a mirar'}
        aria-label={label()}
        onClick={() => props.watch.toggle()}
      >
        <Glyph name="eye" />
        <span class="watch-label">{` ${label()}`}</span>
      </button>
    </span>
  );
}
