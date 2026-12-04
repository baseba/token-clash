import { createSignal, flush } from 'solid-js';
import { music } from '../../../../state/audio.ts';
import { toast } from '../../../../state/toast.ts';
import { randomFace, type Challenge, type PrepFighter, type PrepSide, type PreviewFrame } from '../battle.ts';
import { DIE_SPIN_MS, PREP_TICK_MS, preloadFor, REROLL_BANNER_MS, REROLL_MS, REROLL_SPIN_MS, ROLL_START_MS, ROLL_STEP_MS, ROLL_TAIL_MS, rolledRooms, rolledSides, togglePick, URGENT_MS } from './prep.ts';

export interface PrepSend {
  pick: (picks: number[]) => void;
  draft: (picks: number[]) => void;
  reroll: (index: number) => void;
}

export interface RerollBanner {
  id: number;
  yours: boolean;
  name: string;
}

export interface InfoTarget {
  fighter: PrepFighter;
  side: number;
  index: number | null;
  slot: number;
}

type Selection = { kind: 'choosing'; picks: number[] } | { kind: 'sent'; picks: number[] };

type Roll = { kind: 'still' } | { kind: 'rolling'; sides: ReadonlySet<number>; revealed: number; justRevealed: number };

const STILL: Roll = { kind: 'still' };

const ownSide = (shown: PreviewFrame): PrepSide | undefined => (shown.you === null ? undefined : shown.preview.sides[shown.you]);

export function createPrep(challenge: Pick<Challenge, 'id'>, first: PreviewFrame, send: PrepSend) {
  const rolled = rolledRooms.has(challenge.id) ? [] : rolledSides(first.preview);
  const [frame, setFrame] = createSignal(first);
  const [selection, setSelectionShown] = createSignal<Selection>({ kind: 'choosing', picks: [] });
  const [roll, setRollShown] = createSignal<Roll>(rolled.length ? { kind: 'rolling', sides: new Set(rolled), revealed: 0, justRevealed: -1 } : STILL);
  const [rerolling, setRerolling] = createSignal<ReadonlyMap<number, number>>(new Map());
  const [banners, setBanners] = createSignal<RerollBanner[]>([]);
  const [now, setNow] = createSignal<number | null>(null);
  const [info, setInfo] = createSignal<InfoTarget | null>(null);
  let current = first;
  let selected = selection();
  let rolling = roll();
  let entered = false;
  let revealSeen = false;
  let total = 0;
  let bannerId = 0;
  let root: HTMLElement | undefined;
  let dieTick: ReturnType<typeof setInterval> | undefined;
  let rerollTick: ReturnType<typeof setInterval> | undefined;
  const rerollingNow = new Map<number, number>();
  const seenRerolls = new Map<number, number>();
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (ms: number, run: () => void) => timers.push(setTimeout(run, ms));
  const tick = setInterval(() => setNow(Date.now()), PREP_TICK_MS);

  const setSelection = (next: Selection) => {
    selected = next;
    setSelectionShown(next);
  };
  const setRoll = (next: Roll) => {
    rolling = next;
    setRollShown(next);
  };
  const rollingOn = (shown: Roll, side: number | null) => shown.kind === 'rolling' && side !== null && shown.sides.has(side);

  function revealEffects(step: number) {
    const cards = [...(root?.querySelectorAll<HTMLElement>('.prep-card.reveal:not([data-revealed])') ?? [])];
    if (!cards.length) return;
    music.sfx('reveal', { rate: 2 ** ((step * 2) / 12) });
    for (const card of cards) {
      card.dataset.revealed = '1';
      card.querySelector('.creature')?.classList.add('revealed-flash');
    }
  }

  function startRoll(count: number) {
    dieTick = setInterval(() => {
      for (const die of root?.querySelectorAll('.die.spin') ?? []) die.textContent = randomFace();
    }, DIE_SPIN_MS);
    for (let i = 0; i < count; i++) {
      later(ROLL_START_MS + i * ROLL_STEP_MS, () => {
        if (rolling.kind === 'rolling') setRoll({ ...rolling, revealed: i + 1, justRevealed: i });
        flush();
        revealEffects(i);
      });
    }
    later(ROLL_START_MS + count * ROLL_STEP_MS + ROLL_TAIL_MS, () => {
      setRoll(STILL);
      clearInterval(dieTick);
      rolledRooms.add(challenge.id);
    });
  }

  function playReroll(shown: PreviewFrame, side: number, index: number) {
    rerollingNow.set(side, index);
    setRerolling(new Map(rerollingNow));
    rerollTick ??= setInterval(() => {
      for (const die of root?.querySelectorAll('.reroll-die .die') ?? []) die.textContent = randomFace();
    }, REROLL_SPIN_MS);
    music.sfx('reveal', { rate: 0.8 });
    const id = ++bannerId;
    setBanners((shownBanners) => [...shownBanners, { id, yours: side === shown.you, name: shown.preview.sides[side].name }]);
    later(REROLL_BANNER_MS, () => setBanners((shownBanners) => shownBanners.filter((banner) => banner.id !== id)));
    later(REROLL_MS, () => {
      rerollingNow.delete(side);
      setRerolling(new Map(rerollingNow));
      if (!rerollingNow.size) {
        clearInterval(rerollTick);
        rerollTick = undefined;
      }
      const fighter = current.preview.sides[side].party[index];
      if (fighter) music.sfx('cry', { sprite: fighter.sprite });
      music.sfx('reveal', { rate: 1.5 });
      flush();
      revealEffects(0);
    });
  }

  function take(shown: PreviewFrame) {
    preloadFor(shown.you, shown.preview.sides.map((side) => side.party));
    if (shown.preview.revealed && !revealSeen) {
      revealSeen = true;
      total = Math.max(1, (shown.deadline ?? Date.now()) - Date.now());
    }
    if (!total && shown.deadline) total = Math.max(1, shown.deadline - Date.now());
    const fresh = shown.preview.sides.flatMap((side, i) => (side.rerolled != null && !seenRerolls.has(i) ? [{ side: i, index: side.rerolled }] : []));
    for (const reroll of fresh) seenRerolls.set(reroll.side, reroll.index);
    return fresh;
  }

  take(first);
  if (rolling.kind === 'rolling') startRoll(Math.max(...rolled.map((i) => first.preview.sides[i].party.length)));

  function choose(index: number, needed: number) {
    if (selected.kind === 'sent' || rollingOn(rolling, current.you) || ownSide(current)?.ready) return;
    const next = togglePick(selected.picks, index, needed);
    if (next === 'full') return toast(`Ya elegiste ${needed}: toca uno para sacarlo.`);
    if (next.length > selected.picks.length) {
      const fighter = ownSide(current)?.party[index];
      if (fighter) music.sfx('cry', { sprite: fighter.sprite });
    }
    setSelection({ kind: 'choosing', picks: next });
    send.draft(next.slice());
  }

  function rerollSlot(index: number) {
    if (selected.kind === 'sent' || rollingOn(rolling, current.you) || !ownSide(current)?.canReroll) return;
    if (selected.picks.includes(index)) {
      setSelection({ kind: 'choosing', picks: selected.picks.filter((pick) => pick !== index) });
      send.draft(selected.picks.slice());
    }
    send.reroll(index);
  }

  function confirm() {
    setSelection({ kind: 'sent', picks: selected.picks });
    send.pick(selected.picks.slice());
  }

  return {
    frame,
    picks: () => selection().picks,
    sent: () => selection().kind === 'sent',
    rolling: () => roll().kind === 'rolling',
    rollingOn: (side: number | null) => rollingOn(roll(), side),
    revealed: () => {
      const shown = roll();
      return shown.kind === 'rolling' ? shown.revealed : 0;
    },
    justRevealed: () => {
      const shown = roll();
      return shown.kind === 'rolling' ? shown.justRevealed : -1;
    },
    rerolling,
    banners,
    info,
    timer() {
      const tickAt = now();
      const deadline = frame().deadline;
      if (tickAt === null || !deadline) return null;
      const left = Math.max(0, deadline - tickAt);
      return { seconds: Math.ceil(left / 1000), urgent: left <= URGENT_MS, width: `${total ? Math.min(100, (left / total) * 100) : 100}%` };
    },
    isEntered: () => entered,
    enter() {
      entered = true;
    },
    attachRoot(element: HTMLElement) {
      root = element;
    },
    receive(shown: PreviewFrame) {
      current = shown;
      setFrame(shown);
      for (const reroll of take(shown)) playReroll(shown, reroll.side, reroll.index);
    },
    choose,
    rerollSlot,
    confirm,
    openInfo(target: InfoTarget) {
      setInfo(target);
    },
    closeInfo() {
      setInfo(null);
    },
    destroy() {
      clearInterval(tick);
      clearInterval(dieTick);
      clearInterval(rerollTick);
      timers.forEach(clearTimeout);
    },
  };
}

export type Prep = ReturnType<typeof createPrep>;
