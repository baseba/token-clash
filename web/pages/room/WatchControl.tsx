import { createSignal, Show } from 'solid-js';
import { Glyph } from '../../ui/Glyph.tsx';

export interface WatchState {
  open: () => boolean;
  asked: () => boolean;
  ask: () => void;
  set: (open: boolean) => void;
}

export function createWatchState(request: () => void): WatchState {
  const [open, setOpen] = createSignal(false);
  const [asked, setAsked] = createSignal(false);
  return {
    open,
    asked,
    ask() {
      setAsked(true);
      request();
    },
    set(next) {
      setOpen(next);
      setAsked(false);
    },
  };
}

export function WatchControl(props: { watch: WatchState }) {
  return (
    <span class="watch-control">
      <Show
        when={props.watch.open()}
        fallback={
          <button
            type="button"
            class="btn sm ghost watch-btn"
            disabled={props.watch.asked()}
            data-tip="Deja que tu pelea aparezca en Juegos en vivo para que otros entren a mirar"
            aria-label="Habilitar espectadores"
            onClick={() => props.watch.ask()}
          >
            <Glyph name="eye" />
            <span class="watch-label"> Habilitar espectadores</span>
          </button>
        }
      >
        <span class="chip watch-on" data-tip="Tu pelea aparece en Juegos en vivo" aria-label="Espectadores habilitados">
          <Glyph name="eye" />
          <span class="watch-label"> Espectadores habilitados</span>
        </span>
      </Show>
    </span>
  );
}
