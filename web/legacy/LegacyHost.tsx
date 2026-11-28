import { createEffect } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useBeforeLeave, useLocation, useNavigate } from '@solidjs/router';

export type LegacyNavigate = (path: string, options?: { replace?: boolean }) => void;

export interface LegacyApp {
  connectRouter(navigate: LegacyNavigate): void;
  renderRoute(): void;
  canLeave(): boolean;
}

export function LegacyBridge(props: { legacy: LegacyApp; children?: JSX.Element }) {
  const navigate = useNavigate();
  let legacyNavigating = false;
  props.legacy.connectRouter((path, options) => {
    legacyNavigating = true;
    try {
      navigate(path, { replace: options?.replace, scroll: false });
    } finally {
      legacyNavigating = false;
    }
  });
  useBeforeLeave((event) => {
    if (!legacyNavigating && !props.legacy.canLeave()) event.preventDefault();
  });
  return props.children;
}

export function LegacyHost(props: { legacy: LegacyApp }) {
  const location = useLocation();
  createEffect(
    () => location.pathname + location.search + location.hash,
    () => {
      props.legacy.renderRoute();
    },
  );
  return null;
}
