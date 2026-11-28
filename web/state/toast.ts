import { createSignal } from 'solid-js';

export type ToastMessage = string | Node | readonly (string | Node)[];

export interface ToastState {
  message: ToastMessage;
  layer: Element | null;
  visible: boolean;
}

export const TOAST_MS = 2600;

const [toastState, setToastState] = createSignal<ToastState>({ message: '', layer: null, visible: false });
let hideTimer: ReturnType<typeof setTimeout> | undefined;

export { toastState };

export function toast(message: ToastMessage): void {
  setToastState({ message, layer: document.querySelector('dialog[open]') ?? document.body, visible: true });
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => setToastState((shown) => ({ ...shown, visible: false })), TOAST_MS);
}
