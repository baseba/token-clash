import { createEffect, createSignal, onCleanup } from 'solid-js';
import { trainerShort } from '../../components/room/names.ts';
import {
  BRACKET_HOLD_MS,
  COUNTDOWN_TICK_MS,
  DRAW_SPIN_MS,
  DRAW_START_WINDOW_MS,
  DRAW_STEP_MS,
  drawDuration,
  frameKey,
  isClosed,
  isDrawing,
  type Tournament,
} from './tournament.ts';

export const DRAW_SPIN_TICK_MS = 70;
export const DRAW_LAND_MS = 700;

export interface DrawSlot {
  name: string;
  phase: 'spinning' | 'landing' | 'landed';
}

export type TournamentBoard = ReturnType<typeof createTournamentBoard>;

const showsBracket = (tournament: Tournament): boolean => tournament.status !== 'open' && !isClosed(tournament);
const spinningSlots = (tournament: Tournament): DrawSlot[] => Array.from({ length: (tournament.rounds[0]?.matches.length ?? 0) * 2 }, () => ({ name: '…', phase: 'spinning' }));

export function createTournamentBoard(initial: Tournament, justPlayed: string | null) {
  const timeouts = new Set<ReturnType<typeof setTimeout>>();
  const intervals = new Set<ReturnType<typeof setInterval>>();
  const celebrateUntil = Date.now() + BRACKET_HOLD_MS;
  let offset = initial.serverNow - Date.now();
  let latest = initial;
  let painted = frameKey(initial);
  let drew = false;
  let drawingUntil = 0;
  let scrolled = false;
  let partied = false;
  const nowServer = () => Date.now() + offset;
  const opensDraw = (tournament: Tournament) => !drew && showsBracket(tournament) && isDrawing(tournament, nowServer(), DRAW_START_WINDOW_MS);
  const drawsFirst = opensDraw(initial);
  const [shown, setShown] = createSignal(initial);
  const [drawSlots, setDrawSlots] = createSignal<DrawSlot[] | null>(drawsFirst ? spinningSlots(initial) : null);
  const [celebrating, setCelebrating] = createSignal(Boolean(justPlayed));
  const [now, setNow] = createSignal(Date.now());

  const later = (run: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timeouts.delete(timer);
      run();
    }, ms);
    timeouts.add(timer);
  };
  const every = (run: () => void, ms: number) => {
    const timer = setInterval(run, ms);
    intervals.add(timer);
    return () => {
      clearInterval(timer);
      intervals.delete(timer);
    };
  };
  const setSlot = (index: number, change: Partial<DrawSlot>) => setDrawSlots((slots) => slots && slots.map((slot, i) => (i === index ? { ...slot, ...change } : slot)));

  function runDraw(tournament: Tournament) {
    drawingUntil = Date.now() + drawDuration(tournament.size);
    const names = tournament.seats.map((seat) => trainerShort(seat.name));
    const count = spinningSlots(tournament).length;
    for (let i = 0; i < count; i++) {
      const stopSpin = every(() => setSlot(i, { name: names[Math.floor(Math.random() * names.length)] }), DRAW_SPIN_TICK_MS);
      later(() => {
        stopSpin();
        setSlot(i, { phase: 'landing' });
        later(() => setSlot(i, { phase: 'landed' }), DRAW_LAND_MS);
      }, DRAW_SPIN_MS + i * DRAW_STEP_MS);
    }
    later(() => {
      setDrawSlots(null);
      paint(latest);
    }, drawingUntil - Date.now());
  }

  function paint(tournament: Tournament) {
    setNow(Date.now());
    if (opensDraw(tournament)) {
      setDrawSlots(spinningSlots(tournament));
      runDraw(tournament);
    }
    drew ||= showsBracket(tournament);
    setShown(tournament);
  }

  function update(next: Tournament) {
    offset = next.serverNow - Date.now();
    const key = frameKey(next);
    if (key === painted) return;
    painted = key;
    latest = next;
    if (Date.now() < drawingUntil) return;
    paint(next);
  }

  if (drawsFirst) runDraw(initial);
  drew = showsBracket(initial);
  if (justPlayed) later(() => setCelebrating(false), BRACKET_HOLD_MS);
  createEffect(
    () => shown().nextAt,
    (nextAt) => (nextAt ? every(() => setNow(Date.now()), COUNTDOWN_TICK_MS) : undefined),
  );
  onCleanup(() => {
    timeouts.forEach(clearTimeout);
    intervals.forEach(clearInterval);
    timeouts.clear();
    intervals.clear();
  });
  return {
    shown,
    drawSlots,
    justPlayed: () => (celebrating() ? justPlayed : null),
    serverNow: () => now() + offset,
    update,
    busyUntil: () => Math.max(drawingUntil, justPlayed ? celebrateUntil : 0),
    takeScroll() {
      if (scrolled) return false;
      scrolled = true;
      return true;
    },
    takeConfetti() {
      if (partied) return false;
      partied = true;
      return true;
    },
  };
}
