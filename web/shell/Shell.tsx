import { createEffect, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useBeforeLeave, useLocation, useNavigate } from '@solidjs/router';
import { listenForAudio, music, musicFor } from '../state/audio.ts';
import { loadSprites } from '../state/sprites.ts';
import { createTooltips } from './tooltip.ts';
import { Footer } from './Footer.tsx';
import { Header } from './Header.tsx';
import { RoomBarSlot } from './RoomBarSlot.tsx';
import { Toast } from './Toast.tsx';

const urlOf = (place: { pathname: string; search: string; hash: string }): string => place.pathname + place.search + place.hash;

const followedLinkOf = (event: MouseEvent): HTMLAnchorElement | null => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-link]') : null;
  if (!link || (link.target && link.target.toLowerCase() !== '_self') || link.hasAttribute('download') || link.origin !== window.location.origin) return null;
  return link;
};

function followDataLinks(): { takePendingScroll: () => boolean } {
  const navigate = useNavigate();
  let pendingScroll = false;
  let leaveEvent: { defaultPrevented: boolean } | null = null;
  const leavePrevented = (): boolean => Boolean(leaveEvent?.defaultPrevented);
  useBeforeLeave((event) => {
    leaveEvent = event;
  });
  const follow = (event: MouseEvent) => {
    const link = followedLinkOf(event);
    if (!link) return;
    event.preventDefault();
    const target = urlOf(link);
    if (target === urlOf(window.location)) {
      window.scrollTo(0, 0);
      return;
    }
    pendingScroll = true;
    leaveEvent = null;
    navigate(target, { scroll: false });
    if (leavePrevented()) pendingScroll = false;
    leaveEvent = null;
  };
  document.addEventListener('click', follow);
  onCleanup(() => {
    document.removeEventListener('click', follow);
    pendingScroll = false;
    leaveEvent = null;
  });
  return {
    takePendingScroll: () => {
      const scroll = pendingScroll;
      pendingScroll = false;
      return scroll;
    },
  };
}

export function Shell(props: { children?: JSX.Element; rooms?: JSX.Element }) {
  const location = useLocation();
  const tooltips = createTooltips();
  const links = followDataLinks();
  onCleanup(tooltips.dispose);
  onCleanup(listenForAudio());
  createEffect(
    () => location.pathname,
    (pathname) => {
      void loadSprites();
      const track = musicFor(pathname);
      if (track) music.play(track);
    },
  );
  createEffect(
    () => urlOf(location),
    () => {
      tooltips.hide();
      const followed = links.takePendingScroll();
      const anchor = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
      if (anchor) anchor.scrollIntoView();
      else if (followed) window.scrollTo(0, 0);
    },
  );
  return (
    <>
      <Header />
      {props.rooms}
      <RoomBarSlot />
      <main id="app">{props.children}</main>
      <Footer />
      <Toast />
    </>
  );
}
