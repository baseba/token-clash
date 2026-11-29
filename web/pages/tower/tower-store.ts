import { createSignal, flush, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { api, type ApiRequest } from '../../api/client.ts';
import { reducedMotion } from '../../lib/motion.ts';
import { toast } from '../../state/toast.ts';
import type { TowerData, TowerRun } from './tower.ts';
import type { Cast } from './tower-map.ts';

export interface DialogSpec {
  title?: string;
  label?: string;
  bare?: boolean;
  body: (close: () => void) => JSX.Element;
}

export interface OpenDialog extends DialogSpec {
  id: number;
}

export interface TowerResponse {
  run?: TowerRun;
  challengeId?: string;
}

export interface CallOptions extends ApiRequest {
  render?: boolean;
}

export interface Tower {
  shown: () => TowerData;
  latest: () => TowerData;
  dialogs: () => OpenDialog[];
  openDialog: (spec: DialogSpec) => void;
  closeDialog: (id: number) => void;
  call: (button: HTMLButtonElement | null, path: string, options?: CallOptions) => Promise<TowerResponse | null>;
  render: () => void;
  swap: (apply: () => void) => void;
  cast: () => Cast | null;
  setCast: (cast: Cast | null) => void;
  alive: () => boolean;
}

const withRun = (data: TowerData, run: TowerRun): TowerData => (run.status === 'abandoned' ? { ...data, run: null, last: run } : { ...data, run });

export function createTower(initial: TowerData): Tower {
  let latest = initial;
  let alive = true;
  let cast: Cast | null = null;
  let nextDialog = 0;
  const [shown, setShown] = createSignal(initial);
  const [dialogs, setDialogs] = createSignal<OpenDialog[]>([]);
  onCleanup(() => {
    alive = false;
    cast = null;
  });
  const swap = (apply: () => void) => {
    if (document.startViewTransition && !reducedMotion() && document.querySelector('#app .tw-map')) {
      const transition = document.startViewTransition(() => {
        apply();
        flush();
      });
      transition.ready.catch(() => undefined);
      return;
    }
    apply();
  };
  const render = () => swap(() => setShown({ ...latest }));
  return {
    shown,
    latest: () => latest,
    dialogs,
    openDialog: (spec) => setDialogs((open) => [...open, { ...spec, id: ++nextDialog }]),
    closeDialog: (id) => setDialogs((open) => open.filter((dialog) => dialog.id !== id)),
    async call(button, path, { method = 'POST', body, render: repaint = true } = {}) {
      if (button) button.disabled = true;
      try {
        const response = await api<TowerResponse>(path, { method, body });
        if (response.run) latest = withRun(latest, response.run);
        if (repaint && response.run && alive) render();
        return response;
      } catch (failure) {
        toast((failure as Error).message);
        if (button?.isConnected) button.disabled = false;
        return null;
      }
    },
    render,
    swap,
    cast: () => cast,
    setCast: (next) => {
      cast = next;
    },
    alive: () => alive,
  };
}
