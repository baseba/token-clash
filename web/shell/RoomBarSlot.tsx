import { onCleanup } from 'solid-js';

let slot: HTMLElement | null = null;

export function RoomBarSlot() {
  const element = (<div class="room-bar-slot" />) as HTMLElement;
  slot = element;
  onCleanup(() => {
    if (slot === element) slot = null;
  });
  return element;
}

export const roomBarSlot = (): HTMLElement => slot ?? document.body;
