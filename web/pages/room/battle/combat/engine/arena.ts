import { creature, fx as fxModule, served } from '../../../../../served.ts';
import { element } from '../../../../../shell/hyperscript.ts';
import { POSITIONS, type BattleFighter, type BattleSide, type Position } from '../../battle.ts';
import { SCREEN } from './narration.ts';

const ARENA_WIDTH = 320;
const TRAINER_OFFSTAGE: Record<Position, number> = { me: -150, foe: 150 };
const TRAINER_SLIDE_MS = 500;
const TRAINER_THROW_MS = 420;
const DAMAGE_NUMBER_MS = 1300;
const ABILITY_POP_MS = 1900;

export interface ArenaElements {
  arena: HTMLElement;
  field: HTMLElement;
  spots: Record<Position, HTMLElement>;
  trainers: Record<Position, HTMLElement>;
  trainerImages: Record<Position, HTMLImageElement>;
}

export interface Scene {
  me: string[];
  foe: string[];
}

export interface BattleFx {
  move(event: object, from: HTMLElement, to: HTMLElement): Promise<unknown>;
  charge(key: string | undefined, spot: HTMLElement, other: HTMLElement): Promise<unknown>;
  weather(weather: string | undefined, type: string): Promise<unknown>;
  terrain(terrain: string | undefined): Promise<unknown>;
  status(status: string | undefined, spot: HTMLElement): Promise<unknown>;
  hurt(cause: string | undefined, spot: HTMLElement, other?: HTMLElement | null): Promise<unknown>;
  condition(kind: string | undefined, spot: HTMLElement, other?: HTMLElement | null): Promise<unknown>;
  stat(up: boolean, spot: HTMLElement): unknown;
  warmBalls(balls: string[]): void;
  sendOut(spot: HTMLElement, mine: boolean, onOpen?: () => void, ball?: string): Promise<void>;
  recall(spot: HTMLElement): Promise<void>;
  impact(type: string, spot: HTMLElement): Promise<unknown>;
  preload(keys: (string | null)[]): void;
}

export const calm = (): boolean => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;

export type Arena = ReturnType<typeof createArena>;

export function createArena({ arena, field, spots, trainers, trainerImages }: ArenaElements, scene: Scene) {
  for (const position of POSITIONS) {
    arena.style.setProperty(`--pad-${position}-fill`, scene[position][0]);
    arena.style.setProperty(`--pad-${position}-rim`, scene[position][1]);
  }
  const fitField = () => arena.style.setProperty('--s', String(arena.clientWidth / ARENA_WIDTH));
  const resize = new ResizeObserver(fitField);
  resize.observe(arena);
  fitField();
  const fx: BattleFx = fxModule.createFx(arena, field);
  let destroyed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (ms: number, run: () => void) => {
    if (destroyed) return;
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!destroyed) run();
    }, ms);
    timers.add(timer);
  };
  return {
    fx,
    spot: (position: Position) => spots[position],
    forgetSprites() {
      for (const position of POSITIONS) delete spots[position].dataset.key;
    },
    paintSpot(position: Position, key: string, fighter: BattleFighter, side: BattleSide): boolean {
      const spot = spots[position];
      const fresh = spot.dataset.key !== key;
      if (fresh) {
        spot.dataset.key = key;
        spot.innerHTML = creature.creatureHTML(fighter, { back: position === 'me', eager: true });
      }
      spot.classList.toggle('faint', fighter.hp <= 0);
      const screens = side.screens || {};
      for (const kind of Object.keys(SCREEN)) spot.classList.toggle(`screen-${kind}`, Boolean(screens[kind]) && fighter.hp > 0);
      const shownStatus = fighter.hp > 0 && fighter.status ? fighter.status : '';
      if (shownStatus) spot.dataset.status = shownStatus;
      else delete spot.dataset.status;
      if (!spot.querySelector('.sub-doll')) {
        const doll = element('div', { class: 'sub-doll', 'aria-hidden': 'true' });
        doll.innerHTML = creature.creatureHTML({ sprite: 'substitute' }, { back: position === 'me', eager: true });
        spot.append(doll);
      }
      spot.classList.toggle('has-sub', Boolean(fighter.volatiles?.substitute) && fighter.hp > 0);
      return fresh;
    },
    toggle(position: Position, className: string, on: boolean) {
      spots[position].classList.toggle(className, on);
    },
    setActing(acting: Position | null) {
      for (const position of POSITIONS) spots[position].classList.toggle('acting', acting === position);
    },
    flash(position: Position, className: string, ms: number) {
      const spot = spots[position];
      spot.classList.remove(className);
      void spot.offsetWidth;
      spot.classList.add(className);
      later(ms, () => spot.classList.remove(className));
    },
    popNumber(position: Position, text: string, className = '') {
      const spot = spots[position];
      const img = spot.querySelector<HTMLElement>('.creature img');
      const number = element('span', { class: `dmg-num ${className}`, 'aria-hidden': 'true' }, text);
      number.style.left = `${spot.offsetLeft}px`;
      number.style.top = `${spot.offsetTop - (img?.offsetHeight ?? 40) * 0.6}px`;
      field.append(number);
      later(DAMAGE_NUMBER_MS, () => number.remove());
    },
    abilityPop(position: Position, name: string, ability: string) {
      arena.querySelector(`.ab-pop.${position}`)?.remove();
      const pop = element('div', { class: `ab-pop ${position}`, 'aria-hidden': 'true' }, element('small', null, name), element('b', null, ability));
      arena.append(pop);
      later(ABILITY_POP_MS, () => pop.remove());
    },
    paintTrainer(position: Position, look: string) {
      const img = trainerImages[position];
      const src = served(`/trainers/${look}.png`);
      if (img.getAttribute('src') !== src) img.src = src;
    },
    markLoser(position: Position, lost: boolean) {
      trainers[position].classList.toggle('lost', lost);
    },
    trainerShown: (position: Position) => trainers[position].classList.contains('shown'),
    async trainerSlide(position: Position, show: boolean) {
      const trainer = trainers[position];
      const away = `${TRAINER_OFFSTAGE[position]}px 0`;
      trainer.classList.add('shown');
      await trainer
        .animate(show ? [{ translate: away }, { translate: '0 0' }] : [{ translate: '0 0' }, { translate: away }], {
          duration: calm() ? 1 : TRAINER_SLIDE_MS,
          easing: show ? 'cubic-bezier(.2, .8, .3, 1)' : 'cubic-bezier(.5, 0, .8, .4)',
          fill: 'forwards',
        })
        .finished.catch(() => undefined);
      if (!show) trainer.classList.remove('shown');
    },
    trainerThrow(position: Position): Promise<unknown> {
      if (calm()) return Promise.resolve();
      return trainerImages[position]
        .animate(
          [
            { translate: '0 0', rotate: '0deg' },
            { translate: '6px -2px', rotate: '7deg' },
            { translate: '-2px 0', rotate: '-3deg' },
            { translate: '0 0', rotate: '0deg' },
          ],
          { duration: TRAINER_THROW_MS, easing: 'ease-out' },
        )
        .finished.catch(() => undefined);
    },
    destroy() {
      destroyed = true;
      resize.disconnect();
      timers.forEach(clearTimeout);
      timers.clear();
    },
  };
}
