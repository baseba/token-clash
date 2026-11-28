import { createEffect, onCleanup } from 'solid-js';
import { toastState } from '../state/toast.ts';

export function Toast() {
  let el!: HTMLDivElement;
  createEffect(
    () => toastState(),
    ({ layer }) => {
      if (layer && el.parentElement !== layer) layer.append(el);
    },
  );
  onCleanup(() => el.remove());
  return (
    <div ref={el} id="toast" class={{ show: toastState().visible }} role="status" aria-live="polite">
      {toastState().message}
    </div>
  );
}
