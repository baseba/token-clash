import { createEffect, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useLocation } from '@solidjs/router';
import { LoadingScreen, loadingTextFor } from '../components/LoadingScreen.tsx';
import { listenForAudio, music, musicFor } from '../state/audio.ts';
import { createTooltips } from '../state/tooltip.ts';
import { Footer } from './Footer.tsx';
import { Header } from './Header.tsx';
import { Toast } from './Toast.tsx';

export function Shell(props: { children: (main: HTMLElement) => JSX.Element }) {
  const location = useLocation();
  const tooltips = createTooltips();
  onCleanup(tooltips.dispose);
  onCleanup(listenForAudio());
  createEffect(
    () => location.pathname,
    (pathname) => {
      const track = musicFor(pathname);
      if (track) music.play(track);
    },
  );
  createEffect(
    () => location.pathname + location.search + location.hash,
    () => tooltips.hide(),
  );
  const main = (
    <main id="app">
      <LoadingScreen text={untrack(() => loadingTextFor(location.pathname))} />
    </main>
  ) as HTMLElement;
  return (
    <>
      <Header />
      {main}
      <Footer />
      <Toast />
      {props.children(main)}
    </>
  );
}
