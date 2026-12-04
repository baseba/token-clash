import { createSignal } from 'solid-js';
import { trainerShort } from '../../../names.ts';
import { ballFx, battleAnims, fx as fxModule, trainerSprites } from '../../../../../served.ts';
import { h, type Child } from '../../../../../shell/hyperscript.ts';
import { music } from '../../../../../state/audio.ts';
import type { Arena } from './arena.ts';
import { clone, sleep, type BattleAction, type BattleEvent, type BattleFrame, type BattleSide, type BattleState, type Challenge, type Position } from '../../battle.ts';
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

export type Combat = ReturnType<typeof createCombat>;

const preloadBattle = music.preload as (assets: { sprites: string[]; moves: (string | null)[] }) => void;

export function createCombat(challenge: Challenge, io: CombatIO, windowSkin: string | null | undefined) {
  const [frameShown, setFrameShown] = createSignal<BattleFrame | null>(null);
  const [snapshot, setSnapshot] = createSignal<BattleState | null>(null);
  const [mineShown, setMineShown] = createSignal(0);
  const [playingShown, setPlayingShown] = createSignal(false);
  const [sentShown, setSentShown] = createSignal<string | null>(null);
  const [aimingShown, setAimingShown] = createSignal<number | null>(null);
  const [turnText, setTurnText] = createSignal('');
  const [acting, setActingShown] = createSignal<Position | null>(null);
  const [hp, setHp] = createSignal<Record<Position, HpTween | null>>({ me: null, foe: null });
  const [splash, setSplash] = createSignal<[BattleSide, BattleSide] | null>(null);
  const [result, setResult] = createSignal<ResultView | null>(null);
  const [now, setNow] = createSignal(Date.now());
  const [surrendered, setSurrendered] = createSignal(false);

  let frame: BattleFrame | null = null;
  let view: BattleState | null = null;
  let mine = 0;
  let playing = false;
  let sent: string | null = null;
  let dead = false;
  let backlog = 0;
  let arena: Arena | null = null;
  let lines: CombatLines | null = null;
  const shownHp: Record<Position, number | undefined> = { me: undefined, foe: undefined };
  let attached!: () => void;
  let queue: Promise<unknown> = new Promise<void>((resolve) => (attached = resolve));
  let resultShown!: () => void;
  const shown = new Promise<void>((resolve) => (resultShown = resolve));
  const clock = setInterval(() => setNow(Date.now()), TIMER_TICK_MS);

  const sound = (kind: string, options?: Record<string, unknown>) => {
    if (!dead) music.sfx(kind, options);
  };
  const pos = (side: number): Position => (side === mine ? 'me' : 'foe');
  const activeOf = (side: number) => view!.sides[side].team[view!.sides[side].active];
  const isYou = (side: number) => frame?.you === side;
  const wait = (ms: number) => (document.hidden ? Promise.resolve() : sleep(backlog > 1 ? ms / Math.min(4, backlog) : ms));
  const settle = (played: Played) => (typeof played === 'number' ? wait(played) : played);
  const publish = () => setSnapshot(clone(view));
  const setPlaying = (next: boolean) => {
    playing = next;
    setPlayingShown(next);
  };
  const setSent = (next: string | null) => {
    sent = next;
    setSentShown(next);
  };
  const setAiming = (next: number | null) => setAimingShown(next);

  const capFirst = (parts: Child[]): Child[] => {
    const [first, ...rest] = parts.flat(Infinity as 1) as Child[];
    return typeof first === 'string' ? [first.replace(/\p{L}/u, (letter) => letter.toUpperCase()), ...rest] : [first, ...rest];
  };
  const mon = (side: number, name: string | undefined): Child[] => (isYou(side) ? ['tu ', h('b', null, name)] : [h('b', null, name), ` de ${trainerShort(view!.sides[side].name)}`]);
  const skinClass = windowSkin ? ` win-theme win-${windowSkin}` : '';

  function log(parts: Child, className?: string) {
    if (!lines) return;
    lines.log.append(h('p', { class: className || null }, parts));
    lines.log.scrollTop = lines.log.scrollHeight;
  }

  function say(parts: Child, side: number | null = null, sub = false) {
    if (!lines) return;
    const cloned = ([parts] as Child[]).flat(Infinity as 1).map((part) => (part instanceof Node ? part.cloneNode(true) : part)) as Child[];
    const line = h('span', { class: sub ? 'say-detail' : 'say-main' }, cloned);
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
    setActingShown(position);
    arena?.setActing(position);
  }

  function paint(side: number): number {
    const position = pos(side);
    const sideState = view!.sides[side];
    const fighter = activeOf(side);
    const fresh = arena!.paintSpot(position, `${side}:${sideState.active}:${fighter.uid}:${fighter.sprite}`, fighter, sideState);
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
    setTurnText(view!.status === 'finished' ? 'Fin de la batalla' : `Turno ${view!.turn}`);
  }

  const cry = (side: number, faint = false) => {
    const fighter = activeOf(side);
    if (fighter) sound('cry', { sprite: fighter.sprite, faint });
  };

  async function sendOut(side: number) {
    if (dead) return;
    const position = pos(side);
    const spot = arena!.spot(position);
    arena!.toggle(position, 'incoming', true);
    if (arena!.trainerShown(position)) arena!.trainerThrow(position);
    sound('throw');
    await arena!.fx.sendOut(
      spot,
      position === 'me',
      () => {
        if (dead) return;
        sound('switch');
        music.cues(ballFx.ballSounds(view!.sides[side].ball));
        arena!.toggle(position, 'incoming', false);
        cry(side);
      },
      view!.sides[side].ball,
    );
    if (dead) return;
    arena!.toggle(position, 'incoming', false);
  }

  const trainerLook = (side: number) => view!.sides[side].avatar ?? trainerSprites.trainerSpriteFor(view!.sides[side].name);
  const paintTrainer = (side: number) => arena!.paintTrainer(pos(side), trainerLook(side));

  async function trainersReturn(winner: number | null) {
    if (dead) return;
    for (const side of [0, 1]) {
      paintTrainer(side);
      arena!.markLoser(pos(side), winner !== null && side !== winner);
    }
    await Promise.all((['foe', 'me'] as const).map((position) => arena!.trainerSlide(position, true)));
  }

  function showResult(winner: number | null) {
    if (dead) return;
    const shownResult = resultView(challenge, view!, frame?.you ?? null, mine, winner);
    setResult(shownResult);
    if (shownResult.kind === 'win') music.victory(shownResult.champion ? 'champion' : 'win');
    if (shownResult.kind === 'lose') music.stop();
    resultShown();
  }

  const moveSound = (event: BattleEvent, byPlayer: boolean) => {
    const shape = fxModule.moveShape(event);
    const self = event.kind === 'status' && event.target === 'self' && shape !== 'heal' && shape !== 'weather';
    sound('move', { key: event.key, byPlayer, shape: self ? (shape === 'boost' ? 'boost' : 'aura') : shape, type: event.type });
  };

  const scene: CombatScene = {
    get dead() {
      return dead;
    },
    get view() {
      return view!;
    },
    get mine() {
      return mine;
    },
    get arena() {
      return arena!;
    },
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
    trainersReturn,
    showResult,
  };

  async function introduce(state: BattleState, you: number | null) {
    log(`${trainerShort(view!.sides[0].name)} vs ${trainerShort(view!.sides[1].name)}. ¡A pelear!`, 'turn');
    say(you == null ? `${trainerShort(view!.sides[0].name)} vs ${trainerShort(view!.sides[1].name)}` : '¡A pelear! Elige tu jugada.');
    if (state.turn === 1) {
      setPlaying(true);
      arena!.toggle('foe', 'incoming', true);
      arena!.toggle('me', 'incoming', true);
      setSplash([view!.sides[mine], view!.sides[1 - mine]]);
      await wait(SPLASH_MS);
      if (dead) return;
      setSplash(null);
      paintTrainer(0);
      paintTrainer(1);
      await Promise.all([arena!.trainerSlide('foe', true), arena!.trainerSlide('me', true)]);
      if (dead) return;
      await sendOut(1 - mine);
      if (dead) return;
      arena!.trainerSlide('foe', false);
      await sendOut(mine);
      if (dead) return;
      await arena!.trainerSlide('me', false);
      if (dead) return;
      setPlaying(false);
    }
    if (state.intro?.length) {
      setPlaying(true);
      for (const event of state.intro) {
        if (dead) return;
        await settle(playEvent(scene, event));
      }
      if (dead) return;
      setActing(null);
      setPlaying(false);
      view = clone(state);
      paintAll();
      say(you == null ? 'Eligiendo…' : '¿Qué haces?');
    }
  }

  async function playTurn(message: BattleFrame) {
    setPlaying(true);
    setSent(null);
    setAiming(null);
    if (message.timedOut) log([glyphNode('clock'), ' Se acabó el tiempo: la máquina eligió por quien no alcanzó.'], 'weak');
    let acted = false;
    for (const [i, event] of message.events!.entries()) {
      if (dead) return false;
      if (event.t === 'move' || event.t === 'switch' || event.t === 'charging') {
        if (acted) await wait(ACTION_GAP_MS);
        if (dead) return false;
        acted = true;
      }
      await settle(playEvent(scene, event, event.t !== 'move' || battleAnims.moveLands(message.events, i)));
    }
    if (dead) return false;
    setActing(null);
    setPlaying(false);
    view = clone(message.state);
    paintAll();
    if (view.status === 'active') say(frame!.you == null ? 'Eligiendo…' : view.phase !== 'choose' && !view.sides[frame!.you].mustSwitch ? `${trainerShort(view.sides[1 - frame!.you].name)} elige quién entra…` : '¿Qué haces ahora?');
    return true;
  }

  async function apply(message: BattleFrame) {
    if (dead) return;
    const first = !frame || (message.you != null && message.you !== mine);
    frame = message;
    setFrameShown(message);
    if (first) {
      mine = message.you ?? 0;
      setMineShown(mine);
      io.onLeftSide?.(mine);
      view = clone(message.state);
      const fighters = view.sides.flatMap((side) => side.team.filter(Boolean));
      const moveKeys = fighters.flatMap((fighter) => (fighter.moves ?? []).map((move) => move.key)).filter((key): key is string => Boolean(key));
      const animKeys = [...moveKeys, ...moveKeys.map(battleAnims.chargeAnim), ...battleAnims.COMMON_PRELOAD];
      preloadBattle({ sprites: fighters.map((fighter) => fighter.sprite), moves: animKeys });
      arena!.fx.preload(animKeys);
      const balls = view.sides.map((side) => side.ball ?? 'pb');
      arena!.fx.warmBalls(balls);
      music.preloadCues(balls.flatMap(ballFx.ballSounds));
      arena!.forgetSprites();
      paintAll();
      if (message.state.status === 'active' && !lines!.log.childElementCount) await introduce(message.state, message.you);
      if (dead) return;
      if (message.state.status === 'finished') {
        const winner = message.state.winner;
        tell([winner === null ? 'Empate.' : isYou(winner) ? '¡Ganaste esta batalla!' : `¡${trainerShort(view!.sides[winner].name)} ganó esta batalla!`], { cls: 'win' });
        await trainersReturn(winner);
        if (dead) return;
        showResult(winner);
      }
    } else if (message.events?.length) {
      if (!(await playTurn(message))) return;
    } else if (message.t === 'start' || message.t === 'presence') {
      view = clone(message.state);
      paintAll();
    }
    if (message.you != null && !message.state.sides[message.you].ready && message.t !== 'ready' && message.t !== 'presence') setSent(null);
  }

  const switchOptions = (): BattleAction[] => {
    const shownFrame = frameShown();
    if (shownFrame?.you == null || playingShown() || sentShown() || shownFrame.state?.status !== 'active') return [];
    return (shownFrame.actions ?? []).filter((action) => action.type === 'switch');
  };

  return {
    frame: frameShown,
    snapshot,
    mine: mineShown,
    playing: playingShown,
    sent: sentShown,
    aiming: aimingShown,
    turnText,
    acting,
    hp,
    splash,
    result,
    now,
    surrendered,
    canSurrender: () => Boolean(io.sendSurrender),
    sideAt: (position: Position) => (position === 'me' ? mineShown() : 1 - mineShown()),
    pos: (side: number): Position => (side === mineShown() ? 'me' : 'foe'),
    timer() {
      const shownFrame = frameShown();
      if (!shownFrame?.deadline || shownFrame.state.status !== 'active') return null;
      const seconds = Math.max(0, Math.ceil((shownFrame.deadline - now()) / 1000));
      return { seconds, urgent: seconds <= URGENT_SECONDS };
    },
    switchOptions,
    switchBlockReason(index: number): string | null {
      if (switchOptions().some((action) => action.to === index)) return null;
      const shownFrame = frameShown();
      const state = shownFrame?.state;
      const own = shownFrame?.you == null ? undefined : state?.sides[shownFrame.you];
      if (!state || !own || shownFrame?.you == null) return 'No puedes cambiar ahora.';
      const fighter = own.team[index];
      if (state.status !== 'active') return 'La batalla terminó.';
      if (playingShown()) return 'Espera a que termine de verse el turno.';
      if (sentShown()) return `Ya elegiste: ${sentShown()}.`;
      if (fighter.hp <= 0) return `${fighter.name} está debilitado.`;
      if (index === own.active) return `${fighter.name} ya está en combate.`;
      if (!shownFrame.actions?.length) return state.sides[1 - shownFrame.you].mustSwitch ? 'Espera a que tu rival elija quién entra.' : 'Espera a que tu rival elija.';
      const active = own.team[own.active];
      if (active?.volatiles?.bound || active?.volatiles?.trapped) return `${active.name} está atrapado y no puede cambiar.`;
      return 'No puedes cambiar ahora.';
    },
    act(action: BattleAction, label: string) {
      setSent(label);
      setAiming(null);
      io.sendAction(action);
    },
    aim(slot: number | null) {
      setAiming(slot);
    },
    switchTo(index: number): boolean {
      if (!frame || frame.you == null || playing || sent || frame.state.status !== 'active') return false;
      const action = frame.actions.find((option) => option.type === 'switch' && option.to === index);
      if (!action) return false;
      setSent(`cambiar a ${frame.state.sides[frame.you].team[index].name}`);
      io.sendAction(action);
      return true;
    },
    surrender() {
      setSurrendered(true);
      io.sendSurrender?.();
    },
    dismissResult() {
      setResult(null);
    },
    attach(shownArena: Arena, shownLines: CombatLines) {
      arena = shownArena;
      lines = shownLines;
      attached();
    },
    push(message: BattleFrame) {
      if (message.state) preloadFor(message.you, message.state.sides.map((side) => side.team.filter((fighter) => !fighter.hidden)));
      backlog += 1;
      queue = queue
        .then(() => apply(message))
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
      music.stopCues();
    },
  };
}
