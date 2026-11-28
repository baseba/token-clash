import { createEffect, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useBeforeLeave, useLocation, useNavigate } from '@solidjs/router';
import { api, wsURL } from '../api/client.ts';
import { LoadingScreen, loadingTextFor } from '../components/LoadingScreen.tsx';
import { music, notifier } from '../state/audio.ts';
import { faceOf, facesLoaded } from '../state/faces.ts';
import { forgetSession, loadMe, me, rememberSession, setMe, token } from '../state/session.ts';
import { loadSprites } from '../state/sprites.ts';
import { toast } from '../state/toast.ts';
import { setCameFromMatch } from '../state/tournament-handoff.ts';

export type LegacyNavigate = (path: string, options?: { replace?: boolean; scroll?: boolean }) => void;

export interface ShellServices {
  app: HTMLElement;
  navigate: LegacyNavigate;
  api: typeof api;
  wsURL: typeof wsURL;
  toast: typeof toast;
  music: typeof music;
  notifier: typeof notifier;
  session: { token: typeof token; me: typeof me; setMe: typeof setMe; loadMe: typeof loadMe; rememberSession: typeof rememberSession; forgetSession: typeof forgetSession };
  faceOf: typeof faceOf;
  facesLoaded: Promise<void>;
  loadSprites: typeof loadSprites;
  loadingTextFor: typeof loadingTextFor;
  setCameFromMatch: typeof setCameFromMatch;
}

export interface LegacyApp {
  connectShell(services: ShellServices): void;
  renderRoute(options?: { scroll?: boolean }): void;
  leaveRoute(): void;
}

let legacyMounted = 0;
let pendingScroll = false;

const takePendingScroll = (): boolean => {
  const scroll = pendingScroll;
  pendingScroll = false;
  return scroll;
};

export function LegacyBridge(props: { legacy: LegacyApp; app: HTMLElement; children?: JSX.Element }) {
  const navigate = useNavigate();
  const location = useLocation();
  let leaveEvent: { defaultPrevented: boolean } | null = null;
  const leavePrevented = (): boolean => Boolean(leaveEvent?.defaultPrevented);
  useBeforeLeave((event) => {
    leaveEvent = event;
  });
  props.legacy.connectShell({
    app: props.app,
    navigate: (path, options) => {
      pendingScroll = options?.scroll ?? !options?.replace;
      leaveEvent = null;
      navigate(path, { replace: options?.replace, scroll: false });
      if (leavePrevented()) pendingScroll = false;
      leaveEvent = null;
    },
    api,
    wsURL,
    toast,
    music,
    notifier,
    session: { token, me, setMe, loadMe, rememberSession, forgetSession },
    faceOf,
    facesLoaded,
    loadSprites,
    loadingTextFor,
    setCameFromMatch,
  });
  createEffect(
    () => location.pathname + location.search + location.hash,
    () => {
      if (legacyMounted === 0 && takePendingScroll()) window.scrollTo(0, 0);
    },
  );
  onCleanup(() => {
    pendingScroll = false;
  });
  return props.children;
}

export function LegacyHost(props: { legacy: LegacyApp }) {
  const location = useLocation();
  legacyMounted += 1;
  createEffect(
    () => location.pathname + location.search + location.hash,
    () => {
      props.legacy.renderRoute({ scroll: takePendingScroll() });
    },
  );
  onCleanup(() => {
    legacyMounted -= 1;
    props.legacy.leaveRoute();
  });
  return <LoadingScreen text={untrack(() => loadingTextFor(location.pathname))} />;
}
