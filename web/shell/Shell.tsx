import { createEffect, onCleanup } from 'solid-js';
import { insert, type JSX } from '@solidjs/web';
import { useLocation } from '@solidjs/router';
import { listenForAudio, music, musicFor } from '../state/audio.ts';
import { loadSprites } from '../state/sprites.ts';
import { createTooltips } from '../state/tooltip.ts';
import { Footer } from './Footer.tsx';
import { Header } from './Header.tsx';
import { RoomBarSlot } from './RoomBarSlot.tsx';
import { Toast } from './Toast.tsx';

export function Shell(props: { children: (main: HTMLElement) => JSX.Element }) {
  const location = useLocation();
  const tooltips = createTooltips();
  onCleanup(tooltips.dispose);
  onCleanup(listenForAudio());
  createEffect(
    () => location.pathname,
    (pathname) => {
      loadSprites();
      const track = musicFor(pathname);
      if (track) music.play(track);
    },
  );
  createEffect(
    () => location.pathname + location.search + location.hash,
    () => tooltips.hide(),
  );
  const main = (<main id="app" />) as HTMLElement;
  insert(main, () => props.children(main));
  return (
    <>
      <Header />
      <RoomBarSlot />
      {main}
      <Footer />
      <Toast />
    </>
  );
}
