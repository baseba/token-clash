import { createSignal } from 'solid-js';
import { trainerShort } from '../../../names.ts';
import { ballFx, battleAnims, fx as fxModule, trainerSprites } from '../../../../../served.ts';
import { element, type Child } from '../../../../../shell/hyperscript.ts';
import { music } from '../../../../../state/audio.ts';
import type { Arena } from './arena.ts';
import type { BattleAction, BattleEvent, BattleEventOf, BattleFrame, BattleSide, BattleState, Challenge, Position } from '../../battle.ts';
import { glyphNode, playEvent, type CombatScene, type Played, type TellOptions } from './combat-events.ts';
import { preloadFor } from '../../prep/prep.ts';
import { resultView, type ResultView } from './result.ts';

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
  frame: BattleFrame;
  snapshot: BattleState;
}

type SwitchAction = Extract<BattleAction, { type: 'switch' }>;

type Turn = { kind: 'choosing'; aiming: number | null } | { kind: 'sent'; label: string } | { kind: 'playing'; acting: Position | null };

type Overlay = { kind: 'none' } | { kind: 'splash'; sides: [BattleSide, BattleSide] } | { kind: 'result'; result: ResultView };

const isSwitch = (action: BattleAction): action is SwitchAction => action.type === 'switch';

const CHOOSING: Turn = { kind: 'choosing', aiming: null };
const PLAYING: Turn = { kind: 'playing', acting: null };
const NO_OVERLAY: Overlay = { kind: 'none' };

export type Combat = ReturnType<typeof createCombat>;

const preloadBattle = music.preload as (assets: { sprites: string[]; moves: (string | null)[] }) => void;

export function createCombat(challenge: Challenge, io: CombatIO, windowSkin: string | null | undefined) {
  const [board, setBoard] = createSignal<Board | null>(null);
  const [mineShown, setMineShown] = createSignal(0);
  const [turnShown, setTurnShown] = createSignal<Turn>(CHOOSING);
  const [turnText, setTurnText] = createSignal('');
  const [hp, setHp] = createSignal<Record<Position, HpTween | null>>({ me: null, foe: null });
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

  function createPlayback({ arena, lines }: Stage, first: BattleFrame) {
    let frame = first;
    let view = structuredClone(first.state);
    const mine = first.you ?? 0;
    const shownHp: Record<Position, number | undefined> = { me: undefined, foe: undefined };

    const pos = (side: number): Position => (side === mine ? 'me' : 'foe');
    const activeOf = (side: number) => view.sides[side].team[view.sides[side].active];
    const isYou = (side: number) => frame.you === side;
    const publish = () => setBoard({ frame, snapshot: structuredClone(view) });
    const mon = (side: number, name: string | undefined): Child[] => (isYou(side) ? ['tu ', element('b', null, name)] : [element('b', null, name), ` de ${trainerShort(view.sides[side].name)}`]);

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
      lines.say.className = `say${side == null ? '' : ` by-${pos(side)}`}${skinClass}`;
      lines.say.replaceChildren(line);
    }

    function tell(parts: Child[], { side = null, cls = null, sub = false }: TellOptions = {}) {
      const text = capFirst(parts);
      say(text, side, sub);
      log(sub ? ['↳ ', ...text] : text, [side == null ? '' : `by-${pos(side)}`, sub ? 'sub' : '', cls || ''].filter(Boolean).join(' '));
    }

    function setActing(side: number | null) {
      const position = side == null ? null : pos(side);
      if (turn.kind === 'playing') setTurn({ kind: 'playing', acting: position });
      arena.setActing(position);
    }

    function paint(side: number): number {
      const position = pos(side);
      const sideState = view.sides[side];
      const fighter = activeOf(side);
      const fresh = arena.paintSpot(position, `${side}:${sideState.active}:${fighter.uid}:${fighter.sprite}`, fighter, sideState);
      const last = shownHp[position];
      const from = fresh || last === undefined ? fighter.hp : last;
      const ms = fresh || last === undefined || from === fighter.hp ? 0 : battleAnims.hpTweenMs(from, fighter.hp);
      shownHp[position] = fighter.hp;
      setHp((tweens) => ({ ...tweens, [position]: { from, to: fighter.hp, ms, max: fighter.stats.hp, percent: Boolean(fighter.hpPercent) } }));
      publish();
      return ms;
    }

    function paintAll() {
      paint(0);
      paint(1);
      setTurnText(view.status === 'finished' ? 'Fin de la batalla' : `Turno ${view.turn}`);
    }

    const cry = (side: number, faint = false) => {
      const fighter = activeOf(side);
      if (fighter) sound('cry', { sprite: fighter.sprite, faint });
    };

    async function sendOut(side: number) {
      if (dead) return;
      const position = pos(side);
      const spot = arena.spot(position);
      arena.toggle(position, 'incoming', true);
      if (arena.trainerShown(position)) void arena.trainerThrow(position);
      sound('throw');
      await arena.fx.sendOut(
        spot,
        position === 'me',
        () => {
          if (dead) return;
          sound('switch');
          music.cues(ballFx.ballSounds(view.sides[side].ball));
          arena.toggle(position, 'incoming', false);
          cry(side);
        },
        view.sides[side].ball,
      );
      if (dead) return;
      arena.toggle(position, 'incoming', false);
    }

    const trainerLook = (side: number) => view.sides[side].avatar ?? trainerSprites.trainerSpriteFor(view.sides[side].name);
    const paintTrainer = (side: number) => arena.paintTrainer(pos(side), trainerLook(side));

    async function trainersReturn(winner: number | null) {
      if (dead) return;
      for (const side of [0, 1]) {
        paintTrainer(side);
        arena.markLoser(pos(side), winner !== null && side !== winner);
      }
      await Promise.all((['foe', 'me'] as const).map((position) => arena.trainerSlide(position, true)));
    }

    function showResult(winner: number | null) {
      if (dead) return;
      const result = resultView(challenge, view, frame.you, mine, winner);
      setOverlay({ kind: 'result', result });
      if (result.kind === 'win') music.victory(result.champion ? 'champion' : 'win');
      if (result.kind === 'lose') music.stop();
      resultShown();
    }

    const moveSound = (event: BattleEventOf<'move'>, byPlayer: boolean) => {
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
      draggedSide: null,
      pos,
      activeOf,
      isYou,
      mon,
      capFirst,
      tell,
      log,
      paint,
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

    async function introduce(state: BattleState, you: number | null) {
      const [left, right] = view.sides;
      log(`${trainerShort(left.name)} vs ${trainerShort(right.name)}. ¡A pelear!`, 'turn');
      say(you == null ? `${trainerShort(left.name)} vs ${trainerShort(right.name)}` : '¡A pelear! Elige tu jugada.');
      if (state.turn === 1) {
        setTurn(PLAYING);
        arena.toggle('foe', 'incoming', true);
        arena.toggle('me', 'incoming', true);
        setOverlay({ kind: 'splash', sides: [view.sides[mine], view.sides[1 - mine]] });
        await wait(SPLASH_MS);
        if (dead) return;
        setOverlay(NO_OVERLAY);
        paintTrainer(0);
        paintTrainer(1);
        await Promise.all([arena.trainerSlide('foe', true), arena.trainerSlide('me', true)]);
        if (dead) return;
        await sendOut(1 - mine);
        if (dead) return;
        void arena.trainerSlide('foe', false);
        await sendOut(mine);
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

    async function begin(): Promise<boolean> {
      setMineShown(mine);
      io.onLeftSide?.(mine);
      const fighters = view.sides.flatMap((side) => side.team.filter(Boolean));
      const moveKeys = fighters.flatMap((fighter) => (fighter.moves ?? []).map((move) => move.key)).filter((key): key is string => Boolean(key));
      const animKeys = [...moveKeys, ...moveKeys.map(battleAnims.chargeAnim), ...battleAnims.COMMON_PRELOAD];
      preloadBattle({ sprites: fighters.map((fighter) => fighter.sprite), moves: animKeys });
      arena.fx.preload(animKeys);
      const balls = view.sides.map((side) => side.ball ?? 'pb');
      arena.fx.warmBalls(balls);
      music.preloadCues(balls.flatMap(ballFx.ballSounds));
      arena.forgetSprites();
      paintAll();
      if (first.state.status === 'active' && !lines.log.childElementCount) await introduce(first.state, first.you);
      if (dead) return false;
      if (first.state.status === 'finished') {
        const winner = first.state.winner;
        tell([winner === null ? 'Empate.' : isYou(winner) ? '¡Ganaste esta batalla!' : `¡${trainerShort(view.sides[winner].name)} ganó esta batalla!`], { cls: 'win' });
        await trainersReturn(winner);
        if (dead) return false;
        showResult(winner);
      }
      return true;
    }

    async function playTurn(message: BattleFrame, events: BattleEvent[]) {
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
      if (view.status === 'active') say(you == null ? 'Eligiendo…' : view.phase !== 'choose' && !view.sides[you].mustSwitch ? `${trainerShort(view.sides[1 - you].name)} elige quién entra…` : '¿Qué haces ahora?');
      return true;
    }

    async function next(message: BattleFrame): Promise<boolean> {
      frame = message;
      setBoard((current) => ({ frame: message, snapshot: current?.snapshot ?? structuredClone(view) }));
      if (message.events?.length) return playTurn(message, message.events);
      if (message.type === 'start' || message.type === 'presence') {
        view = structuredClone(message.state);
        paintAll();
      }
      return true;
    }

    return { mine, frame: () => frame, begin, next };
  }

  type Playback = ReturnType<typeof createPlayback>;

  async function apply(stage: Stage, message: BattleFrame) {
    if (dead) return;
    const reseated = playback !== null && message.you != null && message.you !== playback.mine;
    if (playback === null || reseated) {
      playback = createPlayback(stage, message);
      if (!(await playback.begin())) return;
    } else if (!(await playback.next(message))) return;
    if (message.you != null && !message.state.sides[message.you].ready && message.type !== 'ready' && message.type !== 'presence') clearSent();
  }

  const switchOptions = (): SwitchAction[] => {
    const shownFrame = board()?.frame;
    if (shownFrame?.you == null || turnShown().kind !== 'choosing' || shownFrame.state?.status !== 'active') return [];
    return (shownFrame.actions ?? []).filter(isSwitch);
  };

  const sentShown = (): string | null => {
    const current = turnShown();
    return current.kind === 'sent' ? current.label : null;
  };

  return {
    frame: () => board()?.frame ?? null,
    snapshot: () => board()?.snapshot ?? null,
    mine: mineShown,
    playing: () => turnShown().kind === 'playing',
    sent: sentShown,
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
    sideAt: (position: Position) => (position === 'me' ? mineShown() : 1 - mineShown()),
    pos: (side: number): Position => (side === mineShown() ? 'me' : 'foe'),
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
      if (index === own.active) return `${fighter.name} ya está en combate.`;
      if (!shownFrame.actions?.length) return state.sides[1 - you].mustSwitch ? 'Espera a que tu rival elija quién entra.' : 'Espera a que tu rival elija.';
      const active = own.team[own.active];
      if (active?.volatiles?.bound || active?.volatiles?.trapped) return `${active.name} está atrapado y no puede cambiar.`;
      return 'No puedes cambiar ahora.';
    },
    act(action: BattleAction, label: string) {
      if (turn.kind !== 'choosing') return;
      setTurn({ kind: 'sent', label });
      io.sendAction(action);
    },
    aim(slot: number | null) {
      if (turn.kind !== 'choosing') return;
      setTurn({ kind: 'choosing', aiming: slot });
    },
    switchTo(index: number): boolean {
      const shownFrame = playback?.frame();
      const you = shownFrame?.you;
      if (!shownFrame || you == null || turn.kind !== 'choosing' || shownFrame.state.status !== 'active') return false;
      const action = shownFrame.actions.find((option) => option.type === 'switch' && option.to === index);
      if (!action) return false;
      setTurn({ kind: 'sent', label: `cambiar a ${shownFrame.state.sides[you].team[index].name}` });
      io.sendAction(action);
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
    push(message: BattleFrame) {
      if (message.state) preloadFor(message.you, message.state.sides.map((side) => side.team.filter((fighter) => !fighter.hidden)));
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
