import { createEffect, For, Show, untrack } from 'solid-js';
import { Portal } from '@solidjs/web';
import type { DialogSpec, OpenDialog, Tower } from './tower-store.ts';

function TowerDialog(props: { dialog: OpenDialog; onClosed: () => void }) {
  let dialog!: HTMLDialogElement;
  const close = () => dialog.close();
  const spec = untrack(() => props.dialog);
  const body = spec.body(close);
  createEffect(
    () => undefined,
    () => {
      if (!spec.title && !spec.label) dialog.setAttribute('aria-label', dialog.querySelector('h2')?.textContent ?? '');
      dialog.showModal();
    },
  );
  return (
    <dialog ref={dialog} class={spec.bare ? 'info-dlg' : 'info-dlg tw-dlg'} aria-label={spec.title ?? spec.label} onClick={(event) => event.target === event.currentTarget && close()} onClose={() => props.onClosed()}>
      <Show when={!spec.bare} fallback={body}>
        <div class="tw-dlg-body">
          <span class="tw-grab" aria-hidden="true" />
          <Show
            when={spec.title}
            fallback={
              <button type="button" class="info-close tw-float-close" aria-label="Cerrar" onClick={close}>
                ×
              </button>
            }
          >
            <div class="tw-dlg-head">
              <h2>{spec.title}</h2>
              <button type="button" class="info-close" aria-label="Cerrar" onClick={close}>
                ×
              </button>
            </div>
          </Show>
          {body}
        </div>
      </Show>
    </dialog>
  );
}

export function TowerDialogs(props: { tower: Tower }) {
  return (
    <Portal>
      <For each={props.tower.dialogs()}>{(dialog) => <TowerDialog dialog={dialog} onClosed={() => props.tower.closeDialog(dialog.id)} />}</For>
    </Portal>
  );
}

export interface ConfirmSpec {
  title: string;
  text: string;
  stay: string;
  go: string;
  onGo: () => void;
}

export const confirmDialog = (spec: ConfirmSpec): DialogSpec => ({
  title: spec.title,
  body: (close) => (
    <>
      <p>{spec.text}</p>
      <div class="tw-dlg-actions">
        <button class="btn" onClick={close}>
          {spec.stay}
        </button>
        <button
          class="btn primary"
          onClick={() => {
            close();
            spec.onGo();
          }}
        >
          {spec.go}
        </button>
      </div>
    </>
  ),
});
