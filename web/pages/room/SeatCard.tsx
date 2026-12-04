import { createEffect, createMemo, createSignal, Show } from 'solid-js';
import { aiColor, initialOf, trainerShort } from './names.ts';
import { AvatarPic } from '../../trainer/AvatarPic.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import { WinLoss } from '../../trainer/WinLoss.tsx';
import { TrainerName } from './TrainerName.tsx';

export interface Seat {
  name: string;
  avatar?: string | null;
  frame?: string | null;
  ai?: string | null;
  ready: boolean;
  online?: boolean;
  wins: number;
  losses: number;
}

export type SeatAction = () => void | Promise<boolean>;

export function SeatAvatar(props: { seat: Pick<Seat, 'name' | 'avatar' | 'frame' | 'ai'> }) {
  return (
    <Show
      when={props.seat.avatar}
      fallback={
        <div class={`match-avatar${props.seat.ai ? ' is-ai' : ''}`} aria-hidden="true" style={props.seat.ai ? { background: aiColor(props.seat.name) } : undefined}>
          <Show when={props.seat.ai} fallback={initialOf(props.seat.name)}>
            <Glyph name="robot" />
          </Show>
        </div>
      }
    >
      <AvatarPic avatar={props.seat.avatar} size="seat" frame={props.seat.frame} />
    </Show>
  );
}

function createPending(action: () => SeatAction | undefined) {
  const [pending, setPending] = createSignal(false);
  const run = () => {
    setPending(true);
    const done = action()?.();
    if (done) void done.then((ok) => ok || setPending(false));
  };
  return { pending, run, reset: () => setPending(false) };
}

export function SeatCard(props: { seat: Seat; you?: boolean; host?: boolean; onRemove?: SeatAction | null }) {
  const removal = createPending(() => props.onRemove ?? undefined);
  createEffect(
    () => props.seat,
    () => {
      removal.reset();
    },
  );
  return (
    <div class={`seat${props.you ? ' is-you' : ''}${props.seat.ready ? ' is-ready' : ''}${props.seat.online === false ? ' is-away' : ''}`}>
      <SeatAvatar seat={props.seat} />
      <div class="seat-body">
        <span class="seat-name">
          <TrainerName name={props.seat.name} avatar={props.seat.avatar} />
          <Show when={props.host}>
            <span data-tip="Dueño de la sala">
              <Glyph name="crown" label="Dueño de la sala" />
            </span>
          </Show>
          <Show when={props.you}>
            <span class="chip match-you">Tú</span>
          </Show>
        </span>
        <span class="seat-meta">
          <Show when={!props.seat.ai}>
            <WinLoss trainer={props.seat} />
          </Show>
          <Show
            when={props.seat.ready}
            fallback={
              <span class="seat-state">
                <Glyph name="hourglass" /> Esperando
              </span>
            }
          >
            <span class="seat-state ok">
              <Glyph name="check" /> Listo
            </span>
          </Show>
        </span>
        <Show when={props.seat.online === false}>
          <span class="muted small">Desconectado</span>
        </Show>
      </div>
      <Show when={props.onRemove}>
        <button class="btn sm ghost seat-x" type="button" aria-label={`Quitar a ${trainerShort(props.seat.name)}`} data-tip="Quitar" disabled={removal.pending()} onClick={removal.run}>
          ✕
        </button>
      </Show>
    </div>
  );
}

export function ReadyButton(props: { ready: boolean; resetKey?: unknown; onToggle: (ready: boolean) => void | Promise<boolean> }) {
  const ready = createMemo(() => props.ready);
  const toggle = createPending(() => () => props.onToggle(!props.ready));
  createEffect(
    () => [ready(), props.resetKey] as const,
    () => {
      toggle.reset();
    },
  );
  return (
    <button class={`btn ${props.ready ? '' : 'primary'} ready-btn`} aria-pressed={props.ready ? 'true' : 'false'} disabled={toggle.pending()} onClick={toggle.run}>
      <Show when={props.ready} fallback={<><Glyph name="check" /> ¡Estoy listo!</>}>
        Ya no estoy listo
      </Show>
    </button>
  );
}
