import { createSignal } from 'solid-js';
import { trainerShort } from '../../../names.ts';
import { ballFx, battleAnims, fx as fxModule, trainerSprites } from '../../../../../served.ts';
import { element, type Child } from '../../../../../shell/hyperscript.ts';
import { music } from '../../../../../state/audio.ts';
import type { Arena } from './arena.ts';
import type { Aim, BattleAction, BattleFrame, BattleSide, Challenge, Half, Position, SlotChoice } from '../../battle.ts';
import { fieldedOf, fighterAt, slotIndex, spotKey, spotsFor, toBoard, type At, type BoardEvent, type BoardEventOf, type BoardFrame, type BoardState, type Spot, type SpotKey } from './board.ts';
import { glyphNode, playEvent, type CombatScene, type Played, type TellOptions } from './combat-events.ts';
import { battleParties, nearSide, preloadFor } from '../../prep/prep.ts';
import { resultView, type ResultView } from './result.ts';
import { fighterOwner, ownerOf, sideTitle, sideTitles, sideTrainers } from '../duo.ts';

const ACTION_GAP_MS = 750;
const SPLASH_MS = 1700;
const TIMER_TICK_MS = 250;
const URGENT_SECONDS = 10;

export interface HpTween {
  from: number;
  to: number;
  ms: number;
  max: number;
  percent: boolean;
}

export interface CombatIO {
  sendAction: (action: BattleAction) => void;
  sendOrder: (actions: BattleAction[]) => void;
  sendSeen: (turn: number) => void;
  sendSurrender: (() => void) | null;
  onLeftSide?: (side: number) => void;
}

export interface CombatLines {
  log: HTMLElement;
  say: HTMLElement;
}

interface Stage {
  arena: Arena;
  lines: CombatLines;
}

interface Board {
  frame: BoardFrame;
  snapshot: BoardState;
}

type SwitchAction = Extract<BattleAction, { type: 'switch' }>;

export interface Picked {
  action: BattleAction;
  label: string;
  at: At;
}

type Turn = { kind: 'choosing'; slot: number; picked: Picked[]; aiming: number | null } | { kind: 'sent'; label: string; picked: Picked[] } | { kind: 'playing'; acting: Spot | null };

type Overlay = { kind: 'none' } | { kind: 'splash'; sides: [BattleSide, BattleSide] } | { kind: 'result'; result: ResultView };

const isSwitch = (action: BattleAction): action is SwitchAction => action.type === 'switch';

const askedAnew = (before: BoardFrame, after: BoardFrame): boolean => before.state.turn !== after.state.turn || before.state.phase !== after.state.phase || JSON.stringify(before.choices) !== JSON.stringify(after.choices);

const CHOOSING: Turn ={ kind: 'choosing', slot: 0, picked: [], aiming: null };
const NO_HP: Record<SpotKey, HpTween | null> = { foe0: null, foe1: null, me0: null, me1: null };
const PLAYING: Turn = { kind: 'playing', acting: null };
const NO_OVERLAY: Overlay = { kind: 'none' };

export type Combat = ReturnType<typeof createCombat>;

const preloadBattle = music.preload as (assets: { sprites: string[]; moves: (string | null)[] }) => void;

export function createCombat(challenge: Challenge, io: CombatIO, windowSkin: string | null | undefined) {
  const [board, setBoard] = createSignal<Board | null>(null);
  const [mineShown, setMineShown] = createSignal(0);
  const [turnShown, setTurnShown] = createSignal<Turn>(CHOOSING);
  const [turnText, setTurnText] = createSignal('');
  const [hp, setHp] = createSignal<Record<SpotKey, HpTween | null>>(NO_HP);
  const [overlay, setOverlay] = createSignal<Overlay>(NO_OVERLAY);
  const [now, setNow] = createSignal(Date.now());
  const [surrendered, setSurrendered] = createSignal(false);

  let turn: Turn = CHOOSING;
  let playback: Playback | null = null;
  let dead = false;
  let backlog = 0;
  const pauses = new Set<ReturnType<typeof setTimeout>>();
  let attach!: (stage: Stage) => void;
  const attached = new Promise<Stage>((resolve) => (attach = resolve));
  let queue: Promise<unknown> = attached;
  let resultShown!: () => void;
  const shown = new Promise<void>((resolve) => (resultShown = resolve));
  const clock = setInterval(() => setNow(Date.now()), TIMER_TICK_MS);

  const sound = (kind: string, options?: Record<string, unknown>) => {
    if (!dead) music.sfx(kind, options);
  };
  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        pauses.delete(timer);
        resolve();
      }, ms);
      pauses.add(timer);
    });
  const wait = (ms: number) => (document.hidden ? Promise.resolve() : pause(backlog > 1 ? ms / Math.min(4, backlog) : ms));
  const settle = (played: Played) => (typeof played === 'number' ? wait(played) : played);
  const setTurn = (next: Turn) => {
    turn = next;
    setTurnShown(next);
  };
  const clearSent = () => {
    if (turn.kind === 'sent') setTurn(CHOOSING);
  };
  const capFirst = (parts: Child[]): Child[] => {
    const [first, ...rest] = parts.flat(Infinity as 1) as Child[];
    return typeof first === 'string' ? [first.replace(/\p{L}/u, (letter) => letter.toUpperCase()), ...rest] : [first, ...rest];
  };
  const skinClass = windowSkin ? ` win-theme win-${windowSkin}` : '';

  function createPlayback({ arena, lines }: Stage, first: BoardFrame) {
    let frame = first;
    let view = structuredClone(first.state);
    const mine = nearSide(first.you);
    const shownHp: Partial<Record<SpotKey, number>> = {};

    const half = (side: number): Half => (side === mine ? 'me' : 'foe');
    const spotOf = (at: At): Spot => ({ half: half(at.side), slot: at.slot });
    const facing = (at: At): At => ({ side: 1 - at.side, slot: at.slot });
    const fighterIndex = (at: At) => view.sides[at.side].slots[at.slot]?.fighter ?? view.sides[at.side].active;
    const activeOf = (at: At) => view.sides[at.side].team[fighterIndex(at)];
    const slotsOf = (side: number): At[] => view.sides[side].slots.map((_, slot) => ({ side, slot: slotIndex(slot) }));
    const isYou = (side: number) => frame.you === side;
    const publish = () => setBoard({ frame, snapshot: structuredClone(view) });
    const ownerAt = (at: At, name: string | undefined) => {
      const index = fighterIndex(at);
      return view.sides[at.side].team[index]?.name === name ? fighterOwner(frame, at.side, index) : null;
    };
    const mon = (at: At, name: string | undefined): Child[] => {
      const owner = ownerAt(at, name);
      if (owner ? owner.you : isYou(at.side)) return ['tu ', element('b', null, name)];
      return [element('b', null, name), ` de ${owner?.name ?? trainerShort(view.sides[at.side].name)}`];
    };

    function log(parts: Child, className?: string) {
      lines.log.append(element('p', { class: className || null }, parts));
      lines.log.scrollTop = lines.log.scrollHeight;
    }

    function say(parts: Child, side: number | null = null, sub = false) {
      const cloned = ([parts] as Child[]).flat(Infinity as 1).map((part) => (part instanceof Node ? part.cloneNode(true) : part)) as Child[];
      const line = element('span', { class: sub ? 'say-detail' : 'say-main' }, cloned);
      const main = lines.say.querySelector('.say-main');
      if (sub && main) {
        lines.say.querySelector('.say-detail')?.remove();
        lines.say.append(line);
        return;
      }
      lines.say.className = `say${side == null ? '' : ` by-${half(side)}`}${skinClass}`;
      lines.say.replaceChildren(line);
    }

    function tell(parts: Child[], { side = null, cls = null, sub = false }: TellOptions = {}) {
      const text = capFirst(parts);
      say(text, side, sub);
      log(sub ? ['↳ ', ...text] : text, [side == null ? '' : `by-${half(side)}`, sub ? 'sub' : '', cls || ''].filter(Boolean).join(' '));
    }

    function setActing(at: At | null) {
      const acting = at && spotOf(at);
      if (turn.kind === 'playing') setTurn({ kind: 'playing', acting });
      arena.setActing(acting);
    }

    function paint(at: At): number {
      const spot = spotOf(at);
      const key = spotKey(spot);
      const sideState = view.sides[at.side];
      const fighter = activeOf(at);
      const fresh = arena.paintSpot(spot, `${at.side}:${fighterIndex(at)}:${fighter.uid}:${fighter.sprite}`, fighter, sideState);
      const last = shownHp[key];
      const from = fresh || last === undefined ? fighter.hp : last;
      const ms = fresh || last === undefined || from === fighter.hp ? 0 : battleAnims.hpTweenMs(from, fighter.hp);
      shownHp[key] = fighter.hp;
      setHp((tweens) => ({ ...tweens, [key]: { from, to: fighter.hp, ms, max: fighter.stats.hp, percent: Boolean(fighter.hpPercent) } }));
      publish();
      return ms;
    }

    const paintSide = (side: number): number => Math.max(...slotsOf(side).map(paint));

    function paintEvery() {
      paintSide(0);
      paintSide(1);
    }

    function paintAll() {
      paintEvery();
      setTurnText(view.status === 'finished' ? 'Fin de la batalla' : `Turno ${view.turn}`);
    }

    const cry = (at: At, faint = false) => {
      const fighter = activeOf(at);
      if (fighter) sound('cry', { sprite: fighter.sprite, faint });
    };

    async function sendOut(at: At) {
      if (dead) return;
      const position = spotOf(at);
      const spot = arena.spot(position);
      const owner = ownerOf(frame, at.side, fighterIndex(at));
      const ball = owner.ball ?? view.sides[at.side].ball;
      arena.toggle(position, 'incoming', true);
      if (arena.trainerShown(position.half)) void arena.trainerThrow(position.half, owner.partner);
      sound('throw');
      await arena.fx.sendOut(
        spot,
        position.half === 'me',
        () => {
          if (dead) return;
          sound('switch');
          music.cues(ballFx.ballSounds(ball));
          arena.toggle(position, 'incoming', false);
          cry(at);
        },
        ball,
      );
      if (dead) return;
      arena.toggle(position, 'incoming', false);
    }

    const sendOutSide = (side: number) => Promise.all(slotsOf(side).map(sendOut));

    const paintTrainer = (side: number) => arena.paintTrainer(half(side), sideTrainers({ duo: frame.duo, state: view }, side).map((trainer) => trainer.avatar ?? trainerSprites.trainerSpriteFor(trainer.name)));

    async function trainersReturn(winner: number | null) {
      if (dead) return;
      for (const side of [0, 1]) {
        paintTrainer(side);
        arena.markLoser(half(side), winner !== null && side !== winner);
      }
      await Promise.all((['foe', 'me'] as const).map((shown) => arena.trainerSlide(shown, true)));
    }

    function showResult(winner: number | null) {
      if (dead) return;
      const result = resultView(challenge, view, frame.you, mine, winner, frame.duo ? sideTitles(frame) : null);
      setOverlay({ kind: 'result', result });
      if (result.kind === 'win') music.victory(result.champion ? 'champion' : 'win');
      if (result.kind === 'lose') music.stop();
      resultShown();
    }

    const moveSound = (event: BoardEventOf<'move'>, byPlayer: boolean) => {
      const shape = fxModule.moveShape(event);
      const self = event.kind === 'status' && event.target === 'self' && shape !== 'heal' && shape !== 'weather';
      sound('move', { key: event.key, byPlayer, shape: self ? (shape === 'boost' ? 'boost' : 'aura') : shape, type: event.moveType });
    };

    const scene: CombatScene = {
      get dead() {
        return dead;
      },
      get view() {
        return view;
      },
      mine,
      arena,
      currentMove: null,
      lastMove: null,
      draggedSide: null,
      half,
      spotOf,
      facing,
      activeOf,
      isYou,
      teamName: (side: number) => (frame.duo ? sideTitle(frame, side) : null),
      mon,
      capFirst,
      tell,
      log,
      paint,
      paintSide,
      paintEvery,
      flashSide: (side, className, ms) => slotsOf(side).forEach((at) => arena.flash(spotOf(at), className, ms)),
      paintField: publish,
      setActing,
      setTurn: setTurnText,
      sound,
      moveSound,
      cry,
      sendOut,
      wait,
      pause,
      trainersReturn,
      showResult,
    };

    async function introduce(state: BoardState, you: number | null) {
      const [left, right] = view.sides;
      log(`${trainerShort(left.name)} vs ${trainerShort(right.name)}. ¡A pelear!`, 'turn');
      say(you == null ? `${trainerShort(left.name)} vs ${trainerShort(right.name)}` : '¡A pelear! Elige tu jugada.');
      if (state.turn === 1) {
        setTurn(PLAYING);
        for (const side of [1 - mine, mine]) for (const at of slotsOf(side)) arena.toggle(spotOf(at), 'incoming', true);
        setOverlay({ kind: 'splash', sides: [view.sides[mine], view.sides[1 - mine]] });
        await wait(SPLASH_MS);
        if (dead) return;
        setOverlay(NO_OVERLAY);
        paintTrainer(0);
        paintTrainer(1);
        await Promise.all([arena.trainerSlide('foe', true), arena.trainerSlide('me', true)]);
        if (dead) return;
        await sendOutSide(1 - mine);
        if (dead) return;
        void arena.trainerSlide('foe', false);
        await sendOutSide(mine);
        if (dead) return;
        await arena.trainerSlide('me', false);
        if (dead) return;
        setTurn(CHOOSING);
      }
      if (state.intro?.length) {
        setTurn(PLAYING);
        for (const event of state.intro) {
          if (dead) return;
          await settle(playEvent(scene, event));
        }
        if (dead) return;
        setActing(null);
        setTurn(CHOOSING);
        view = structuredClone(state);
        paintAll();
        say(you == null ? 'Eligiendo…' : '¿Qué haces?');
      }
    }

    function preloadShown(state: BoardState, events: readonly BoardEvent[] = []) {
      const fighters = state.sides.flatMap((side) => side.team.filter(Boolean));
      const usedKeys = events.flatMap((event) => (event.type === 'move' || event.type === 'charging' ? [event.key] : []));
      const moveKeys = [...fighters.flatMap((fighter) => (fighter.moves ?? []).map((move) => move.key)), ...usedKeys].filter((key): key is string => Boolean(key));
      const animKeys = [...moveKeys, ...moveKeys.map(battleAnims.chargeAnim), ...battleAnims.COMMON_ANIMS];
      preloadBattle({ sprites: fighters.map((fighter) => fighter.sprite), moves: animKeys });
      arena.fx.preload(animKeys);
    }

    async function begin(): Promise<boolean> {
      setMineShown(mine);
      io.onLeftSide?.(mine);
      preloadShown(view);
      const balls = [...new Set([...view.sides.map((side) => side.ball ?? 'pb'), ...(frame.duo?.seats ?? []).flatMap((seat) => seat.ball ?? [])])];
      arena.fx.warmBalls(balls);
      music.preloadCues(balls.flatMap(ballFx.ballSounds));
      arena.setSlots(view.slots);
      arena.forgetSprites();
      paintAll();
      if (first.state.status === 'active' && !lines.log.childElementCount) await introduce(first.state, first.you);
      if (dead) return false;
      if (first.state.status === 'finished') {
        const winner = first.state.winner;
        tell([winner === null ? 'Empate.' : isYou(winner) ? (frame.duo ? '¡Ganaron esta batalla!' : '¡Ganaste esta batalla!') : frame.duo ? `¡${sideTitle(frame, winner)} ganaron esta batalla!` : `¡${trainerShort(view.sides[winner].name)} ganó esta batalla!`], { cls: 'win' });
        await trainersReturn(winner);
        if (dead) return false;
        showResult(winner);
      }
      return true;
    }

    async function playTurn(message: BoardFrame, events: BoardEvent[]) {
      setTurn(PLAYING);
      if (message.timedOut) log([glyphNode('clock'), ' Se acabó el tiempo: la máquina eligió por quien no alcanzó.'], 'weak');
      let acted = false;
      for (const [i, event] of events.entries()) {
        if (dead) return false;
        if (event.type === 'move' || event.type === 'switch' || event.type === 'charging') {
          if (acted) await wait(ACTION_GAP_MS);
          if (dead) return false;
          acted = true;
        }
        await settle(playEvent(scene, event, event.type !== 'move' || battleAnims.moveLands(events, i)));
      }
      if (dead) return false;
      setActing(null);
      setTurn(CHOOSING);
      view = structuredClone(message.state);
      paintAll();
      const you = frame.you;
      if (view.status === 'active') say(you == null ? 'Eligiendo…' : view.phase !== 'choose' && !view.sides[you].slots.some((slot) => slot.mustSwitch) ? frame.duo ? 'La pareja rival elige quién entra…' : `${trainerShort(view.sides[1 - you].name)} elige quién entra…` : '¿Qué haces ahora?');
      return true;
    }

    async function next(message: BoardFrame): Promise<boolean> {
      const previous = frame;
      frame = message;
      preloadShown(message.state, message.events);
      setBoard((current) => ({ frame: message, snapshot: current?.snapshot ?? structuredClone(view) }));
      if (message.events?.length) return playTurn(message, message.events);
      if (turn.kind === 'choosing' && askedAnew(previous, message)) setTurn(CHOOSING);
      if (message.type === 'start' || message.type === 'presence') {
        view = structuredClone(message.state);
        paintAll();
      }
      return true;
    }

    return { mine, frame: () => frame, begin, next };
  }

  type Playback = ReturnType<typeof createPlayback>;

  async function apply(stage: Stage, message: BoardFrame) {
    if (dead) return;
    const reseated = playback !== null && message.you != null && message.you !== playback.mine;
    if (playback === null || reseated) {
      playback = createPlayback(stage, message);
      if (!(await playback.begin())) return;
    } else if (!(await playback.next(message))) return;
    if (message.you != null && !message.state.sides[message.you].ready && message.type !== 'ready' && message.type !== 'presence') clearSent();
  }

  const choiceNow = (): SlotChoice | null => {
    const current = turnShown();
    const shownFrame = board()?.frame;
    if (current.kind !== 'choosing' || shownFrame?.you == null || shownFrame.state.status !== 'active') return null;
    return shownFrame.choices[current.slot] ?? null;
  };

  const pickedNow = (): Picked[] => {
    const current = turnShown();
    return current.kind === 'choosing' ? current.picked : [];
  };

  const pickedSwitch = (index: number): boolean => pickedNow().some((picked) => picked.action.type === 'switch' && picked.action.to === index);

  const switchOptions = (): SwitchAction[] => (choiceNow()?.actions ?? []).filter(isSwitch).filter((action) => !pickedSwitch(action.to));

  const sentShown = (): string | null => {
    const current = turnShown();
    return current.kind === 'sent' ? current.label : null;
  };

  const aimNow = (): { choice: SlotChoice; aim: Aim } | null => {
    const current = turnShown();
    const choice = choiceNow();
    if (!choice || current.kind !== 'choosing' || current.aiming === null) return null;
    const aim = choice.aims.find((option) => option.move === current.aiming);
    return aim ? { choice, aim } : null;
  };

  const halfOf = (side: number): Half => (side === mineShown() ? 'me' : 'foe');

  const spotFor = (option: Position): Spot => ({ half: halfOf(option.side), slot: slotIndex(option.slot) });

  function aimOn(option: Position): boolean {
    const shown = aimNow();
    const state = board()?.frame.state;
    if (!shown || !state || !shown.aim.options.some((candidate) => candidate.side === option.side && candidate.slot === option.slot)) return false;
    const user = fighterAt(state, { side: shown.choice.at.side, slot: slotIndex(shown.choice.at.slot) });
    const target = fighterAt(state, { side: option.side, slot: slotIndex(option.slot) });
    act({ type: 'move', move: shown.aim.move, aim: option }, `${user?.name ?? ''}: ${user?.moves[shown.aim.move]?.name ?? ''} → ${target?.name ?? ''}`);
    return true;
  }

  function act(action: BattleAction, label: string) {
    const choice = choiceNow();
    if (turn.kind !== 'choosing' || !choice) return;
    const shownFrame = board()?.frame;
    const picked = [...turn.picked, { action, label, at: { side: choice.at.side, slot: slotIndex(choice.at.slot) } }];
    if (picked.length < (shownFrame?.choices.length ?? 0)) {
      setTurn({ kind: 'choosing', slot: picked.length, picked, aiming: null });
      return;
    }
    setTurn({ kind: 'sent', label: picked.map((shown) => shown.label).join(' · '), picked });
    if (shownFrame?.state.slots === 2) io.sendOrder(picked.map((shown) => shown.action));
    else io.sendAction(action);
  }

  return {
    frame: () => board()?.frame ?? null,
    snapshot: () => board()?.snapshot ?? null,
    spots: () => spotsFor(board()?.frame.state.slots ?? 1),
    mine: mineShown,
    playing: () => turnShown().kind === 'playing',
    sent: sentShown,
    sentPicks: (): Picked[] => {
      const current = turnShown();
      return current.kind === 'sent' ? current.picked : [];
    },
    choice: choiceNow,
    picked: pickedNow,
    aiming: () => {
      const current = turnShown();
      return current.kind === 'choosing' ? current.aiming : null;
    },
    turnText,
    acting: () => {
      const current = turnShown();
      return current.kind === 'playing' ? current.acting : null;
    },
    hp,
    splash: () => {
      const shownOverlay = overlay();
      return shownOverlay.kind === 'splash' ? shownOverlay.sides : null;
    },
    result: () => {
      const shownOverlay = overlay();
      return shownOverlay.kind === 'result' ? shownOverlay.result : null;
    },
    now,
    surrendered,
    canSurrender: () => Boolean(io.sendSurrender),
    sideAt: (shown: Half) => (shown === 'me' ? mineShown() : 1 - mineShown()),
    half: halfOf,
    aimSpots: (): Spot[] => aimNow()?.aim.options.map(spotFor) ?? [],
    aimOn,
    aimAt: (spot: Spot): boolean => aimOn({ side: spot.half === 'me' ? mineShown() : 1 - mineShown(), slot: spot.slot }),
    timer() {
      const shownFrame = board()?.frame;
      if (!shownFrame?.deadline || shownFrame.state.status !== 'active') return null;
      const seconds = Math.max(0, Math.ceil((shownFrame.deadline - now()) / 1000));
      return { seconds, urgent: seconds <= URGENT_SECONDS };
    },
    switchOptions,
    switchBlockReason(index: number): string | null {
      if (switchOptions().some((action) => action.to === index)) return null;
      const shownFrame = board()?.frame;
      const you = shownFrame?.you;
      if (!shownFrame || you == null) return 'No puedes cambiar ahora.';
      const state = shownFrame.state;
      const own = state.sides[you];
      if (!own) return 'No puedes cambiar ahora.';
      const fighter = own.team[index];
      const shownSent = sentShown();
      if (state.status !== 'active') return 'La batalla terminó.';
      if (turnShown().kind === 'playing') return 'Espera a que termine de verse el turno.';
      if (shownSent) return `Ya elegiste: ${shownSent}.`;
      if (fighter.hp <= 0) return `${fighter.name} está debilitado.`;
      if (fieldedOf(own).has(index)) return `${fighter.name} ya está en combate.`;
      if (pickedSwitch(index)) return `${fighter.name} ya entra por tu otro Pokémon.`;
      if (!shownFrame.choices.length) return state.sides[1 - you].slots.some((slot) => slot.mustSwitch) ? 'Espera a que tu rival elija quién entra.' : 'Espera a que tu rival elija.';
      const at = choiceNow()?.at;
      const active = own.team[at ? (own.slots[at.slot]?.fighter ?? own.active) : own.active];
      if (active?.volatiles?.bound || active?.volatiles?.trapped) return `${active.name} está atrapado y no puede cambiar.`;
      return 'No puedes cambiar ahora.';
    },
    act,
    aim(move: number | null) {
      if (turn.kind !== 'choosing') return;
      setTurn({ ...turn, aiming: move });
    },
    back() {
      if (turn.kind !== 'choosing' || turn.slot === 0) return;
      setTurn({ kind: 'choosing', slot: turn.slot - 1, picked: turn.picked.slice(0, -1), aiming: null });
    },
    switchTo(index: number): boolean {
      const you = board()?.frame.you;
      const action = switchOptions().find((option) => option.to === index);
      if (you == null || !action) return false;
      act(action, `cambiar a ${board()?.frame.state.sides[you].team[index].name ?? ''}`);
      return true;
    },
    surrender() {
      setSurrendered(true);
      io.sendSurrender?.();
    },
    dismissResult() {
      setOverlay(NO_OVERLAY);
    },
    attach(arena: Arena, lines: CombatLines) {
      attach({ arena, lines });
    },
    push(wire: BattleFrame) {
      if (wire.state) preloadFor(battleParties(wire.state, wire.you));
      const message = toBoard(wire);
      backlog += 1;
      queue = queue
        .then(() => attached)
        .then((stage) => apply(stage, message))
        .then(() => {
          if (message.state && !dead) io.sendSeen(message.state.turn);
        })
        .catch((failure) => console.error(failure))
        .finally(() => (backlog -= 1));
    },
    resultShown: () => shown,
    destroy() {
      dead = true;
      clearInterval(clock);
      for (const timer of pauses) clearTimeout(timer);
      pauses.clear();
      music.stopCues();
    },
  };
}
