import { createEffect, createSignal, flush, onCleanup, untrack } from 'solid-js';
import { music } from '../../../../state/audio.ts';
import { toast } from '../../../../state/toast.ts';
import { randomFace, type Challenge, type PrepFighter, type PreviewFrame } from '../battle.ts';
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

export function createPrep(challenge: Challenge, frame: () => PreviewFrame, send: PrepSend) {
  const initialRolled = rolledRooms.has(challenge.id) ? [] : rolledSides(untrack(frame).preview);
  const [picks, setPicks] = createSignal<number[]>([]);
  const [sent, setSent] = createSignal(false);
  const [rolling, setRolling] = createSignal(initialRolled.length > 0);
  const [rollSides, setRollSides] = createSignal<ReadonlySet<number>>(new Set(initialRolled));
  const [revealed, setRevealed] = createSignal(0);
  const [justRevealed, setJustRevealed] = createSignal(-1);
  const [rerolling, setRerolling] = createSignal<ReadonlyMap<number, number>>(new Map());
  const [banners, setBanners] = createSignal<RerollBanner[]>([]);
  const [now, setNow] = createSignal<number | null>(null);
  const [info, setInfo] = createSignal<InfoTarget | null>(null);
  let pickList: number[] = [];
  let sentPick = false;
  let rollingNow = initialRolled.length > 0;
  let rollingSides = new Set<number>(initialRolled);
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

  const rollingOn = (side: number | null) => rolling() && side !== null && rollSides().has(side);
  const rollingOnNow = (side: number | null) => rollingNow && side !== null && rollingSides.has(side);
  const tick = setInterval(() => setNow(Date.now()), PREP_TICK_MS);
  const commitPicks = (next: number[]) => {
    pickList = next;
    setPicks(next);
  };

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
    rollingNow = true;
    setRolling(true);
    setRevealed(0);
    dieTick = setInterval(() => {
      for (const die of root?.querySelectorAll('.die.spin') ?? []) die.textContent = randomFace();
    }, DIE_SPIN_MS);
    for (let i = 0; i < count; i++) {
      later(ROLL_START_MS + i * ROLL_STEP_MS, () => {
        setRevealed(i + 1);
        setJustRevealed(i);
        flush();
        revealEffects(i);
      });
    }
    later(ROLL_START_MS + count * ROLL_STEP_MS + ROLL_TAIL_MS, () => {
      rollingNow = false;
      setRolling(false);
      setJustRevealed(-1);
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
      const fighter = frame().preview.sides[side].party[index];
      if (fighter) music.sfx('cry', { sprite: fighter.sprite });
      music.sfx('reveal', { rate: 1.5 });
      flush();
      revealEffects(0);
    });
  }

  createEffect(
    () => frame(),
    (shown, previous) => {
      const first = !previous;
      preloadFor(shown.you, shown.preview.sides.map((side) => side.party));
      if (shown.preview.revealed && !revealSeen) {
        revealSeen = true;
        total = Math.max(1, (shown.deadline ?? Date.now()) - Date.now());
      }
      if (!total && shown.deadline) total = Math.max(1, shown.deadline - Date.now());
      const fresh = shown.preview.sides.map((side, i) => (side.rerolled != null && !seenRerolls.has(i) ? i : null)).filter((i): i is number => i !== null);
      for (const side of fresh) seenRerolls.set(side, shown.preview.sides[side].rerolled!);
      if (!first) for (const side of fresh) playReroll(shown, side, shown.preview.sides[side].rerolled!);
      if (first && !rolledRooms.has(challenge.id)) {
        const rolled = rolledSides(shown.preview);
        if (rolled.length) {
          rollingSides = new Set(rolled);
          setRollSides(rollingSides);
          startRoll(Math.max(...rolled.map((i) => shown.preview.sides[i].party.length)));
        }
      }
      entered = true;
    },
  );

  onCleanup(() => {
    clearInterval(tick);
    clearInterval(dieTick);
    clearInterval(rerollTick);
    timers.forEach(clearTimeout);
  });

  function choose(index: number, needed: number) {
    const shown = frame();
    if (sentPick || rollingOnNow(shown.you) || shown.preview.sides[shown.you!]?.ready) return;
    const next = togglePick(pickList, index, needed);
    if (next === 'full') return toast(`Ya elegiste ${needed}: toca uno para sacarlo.`);
    if (next.length > pickList.length) {
      const fighter = shown.preview.sides[shown.you!]?.party[index];
      if (fighter) music.sfx('cry', { sprite: fighter.sprite });
    }
    commitPicks(next);
    send.draft(next.slice());
  }

  function rerollSlot(index: number) {
    const shown = frame();
    if (sentPick || rollingOnNow(shown.you) || !shown.preview.sides[shown.you!]?.canReroll) return;
    if (pickList.includes(index)) {
      commitPicks(pickList.filter((pick) => pick !== index));
      send.draft(pickList.slice());
    }
    send.reroll(index);
  }

  function confirm() {
    sentPick = true;
    setSent(true);
    send.pick(pickList.slice());
  }

  return {
    picks,
    sent,
    rolling,
    rollingOn,
    revealed,
    justRevealed,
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
    attachRoot(element: HTMLElement) {
      root = element;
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
  };
}

export type Prep = ReturnType<typeof createPrep>;
