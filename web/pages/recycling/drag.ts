import { animateOnce, EDGE_SCROLL_ZONE, HOLD_TO_DRAG_MS, type Scheduler } from './recycling.ts';

const DRAG_THRESHOLD = 6;
const TAP_DISTANCE = 10;
const SNAP_BACK_MS = 220;
const MAX_TILT = 8;

export interface DragTarget {
  mouth: HTMLElement;
  machine: HTMLElement;
  schedule: Scheduler;
  onDrop(): void;
  onTap(): void;
}

export function startDrag(event: PointerEvent, source: HTMLElement, target: DragTarget): () => void {
  const { mouth, machine, schedule } = target;
  const touch = event.pointerType === 'touch';
  const rect = source.getBoundingClientRect();
  const offset = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  const begin = { x: event.clientX, y: event.clientY };
  let last = begin;
  let ghost: HTMLElement | null = null;
  let held = !touch;
  let scrollFrame = 0;
  const cancelHold = touch
    ? schedule.later(() => {
        held = true;
        source.classList.add('is-held');
        navigator.vibrate?.(12);
      }, HOLD_TO_DRAG_MS)
    : () => undefined;
  const blockScroll = (move: TouchEvent) => {
    if (held && move.cancelable) move.preventDefault();
  };
  const over = (pointerX: number, pointerY: number) => {
    const box = mouth.getBoundingClientRect();
    return pointerX >= box.left - 24 && pointerX <= box.right + 24 && pointerY >= box.top - 40 && pointerY <= box.bottom + 30;
  };
  const scrollNearEdges = () => {
    const top = EDGE_SCROLL_ZONE - last.y;
    const bottom = last.y - (innerHeight - EDGE_SCROLL_ZONE);
    const speed = top > 0 ? -top / 4 : bottom > 0 ? bottom / 4 : 0;
    if (speed) {
      scrollBy(0, speed);
      machine.classList.toggle('is-hot', over(last.x, last.y));
    }
    scrollFrame = schedule.frame(scrollNearEdges);
  };
  const move = (moved: PointerEvent) => {
    last = { x: moved.clientX, y: moved.clientY };
    if (!ghost) {
      if (!held || Math.hypot(moved.clientX - begin.x, moved.clientY - begin.y) < DRAG_THRESHOLD) return;
      ghost = source.cloneNode(true) as HTMLElement;
      ghost.classList.add('drag-ghost');
      Object.assign(ghost.style, { width: `${rect.width}px`, height: `${rect.height}px` });
      document.body.append(ghost);
      source.classList.add('is-dragging');
      machine.classList.add('is-waiting');
      scrollFrame = schedule.frame(scrollNearEdges);
    }
    const tilt = Math.max(-MAX_TILT, Math.min(MAX_TILT, (moved.movementX ?? 0) * 0.6));
    ghost.style.transform = `translate(${moved.clientX - offset.x}px, ${moved.clientY - offset.y}px) rotate(${tilt}deg)`;
    machine.classList.toggle('is-hot', over(moved.clientX, moved.clientY));
  };
  const release = () => {
    cancelHold();
    schedule.cancelFrame(scrollFrame);
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', end);
    removeEventListener('pointercancel', end);
    source.removeEventListener('touchmove', blockScroll);
    source.classList.remove('is-held');
    machine.classList.remove('is-waiting', 'is-hot');
  };
  function end(ended: PointerEvent) {
    release();
    const dragged = ghost;
    if (!dragged) {
      const tapped = touch && ended.type === 'pointerup' && Math.hypot(ended.clientX - begin.x, ended.clientY - begin.y) < TAP_DISTANCE;
      if (tapped) source.addEventListener('click', () => target.onTap(), { once: true });
      return;
    }
    if (ended.type === 'pointerup' && over(ended.clientX, ended.clientY)) {
      dragged.remove();
      target.onDrop();
      return;
    }
    const back = source.getBoundingClientRect();
    void animateOnce(dragged, [{ transform: dragged.style.transform }, { transform: `translate(${back.left}px, ${back.top}px)` }], { duration: SNAP_BACK_MS, easing: 'ease-out' }).finally(() => {
      dragged.remove();
      source.classList.remove('is-dragging');
    });
  }
  if (touch) source.addEventListener('touchmove', blockScroll, { passive: false });
  addEventListener('pointermove', move);
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  return () => {
    release();
    ghost?.remove();
    source.classList.remove('is-dragging');
  };
}
