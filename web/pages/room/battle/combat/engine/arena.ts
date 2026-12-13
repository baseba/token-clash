import { creature, fx as fxModule, served } from '../../../../../served.ts';
import { element } from '../../../../../shell/hyperscript.ts';
import { HALVES, type BattleFighter, type BattleSide, type Half } from '../../battle.ts';
import { SPOT_KEYS, spotKey, type Spot, type SpotKey } from './board.ts';
import { SCREEN } from './narration.ts';

const ARENA_WIDTH = 320;
const TRAINER_OFFSTAGE: Record<Half, number> = { me: -150, foe: 150 };
const TRAINER_SLIDE_MS = 500;
const TRAINER_THROW_MS = 420;
const DAMAGE_NUMBER_MS = 1300;
const ABILITY_POP_MS = 1900;

export interface ArenaElements {
  arena: HTMLElement;
  field: HTMLElement;
  spots: Record<SpotKey, HTMLElement>;
  trainers: Record<Half, HTMLElement>;
  trainerImages: Record<Half, HTMLImageElement>;
  partnerImages: Record<Half, HTMLImageElement>;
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

export function createArena({ arena, field, spots, trainers, trainerImages, partnerImages }: ArenaElements, scene: Scene) {
  for (const half of HALVES) {
    arena.style.setProperty(`--pad-${half}-fill`, scene[half][0]);
    arena.style.setProperty(`--pad-${half}-rim`, scene[half][1]);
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
    spot: (at: Spot) => spots[spotKey(at)],
    setSlots(slots: 1 | 2) {
      arena.dataset.slots = String(slots);
      spots.foe1.hidden = slots !== 2;
      spots.me1.hidden = slots !== 2;
    },
    forgetSprites() {
      for (const key of SPOT_KEYS) delete spots[key].dataset.key;
    },
    paintSpot(at: Spot, key: string, fighter: BattleFighter, side: BattleSide): boolean {
      const spot = spots[spotKey(at)];
      const fresh = spot.dataset.key !== key;
      if (fresh) {
        spot.dataset.key = key;
        spot.innerHTML = creature.creatureHTML(fighter, { back: at.half === 'me', eager: true });
      }
      spot.classList.toggle('faint', fighter.hp <= 0);
      const screens = side.screens || {};
      for (const kind of Object.keys(SCREEN)) spot.classList.toggle(`screen-${kind}`, Boolean(screens[kind]) && fighter.hp > 0);
      const shownStatus = fighter.hp > 0 && fighter.status ? fighter.status : '';
      if (shownStatus) spot.dataset.status = shownStatus;
      else delete spot.dataset.status;
      if (!spot.querySelector('.sub-doll')) {
        const doll = element('div', { class: 'sub-doll', 'aria-hidden': 'true' });
        doll.innerHTML = creature.creatureHTML({ sprite: 'substitute' }, { back: at.half === 'me', eager: true });
        spot.append(doll);
      }
      spot.classList.toggle('has-sub', Boolean(fighter.volatiles?.substitute) && fighter.hp > 0);
      return fresh;
    },
    toggle(at: Spot, className: string, on: boolean) {
      spots[spotKey(at)].classList.toggle(className, on);
    },
    setActing(acting: Spot | null) {
      const actingKey = acting && spotKey(acting);
      for (const key of SPOT_KEYS) spots[key].classList.toggle('acting', actingKey === key);
    },
    flash(at: Spot, className: string, ms: number) {
      const spot = spots[spotKey(at)];
      spot.classList.remove(className);
      void spot.offsetWidth;
      spot.classList.add(className);
      later(ms, () => spot.classList.remove(className));
    },
    popNumber(at: Spot, text: string, className = '') {
      const spot = spots[spotKey(at)];
      const img = spot.querySelector<HTMLElement>('.creature img');
      const number = element('span', { class: `dmg-num ${className}`, 'aria-hidden': 'true' }, text);
      number.style.left = `${spot.offsetLeft}px`;
      number.style.top = `${spot.offsetTop - (img?.offsetHeight ?? 40) * 0.6}px`;
      field.append(number);
      later(DAMAGE_NUMBER_MS, () => number.remove());
    },
    abilityPop(at: Spot, name: string, ability: string) {
      arena.querySelector(`.ab-pop.${at.half}`)?.remove();
      const pop = element('div', { class: `ab-pop ${at.half}`, 'aria-hidden': 'true' }, element('small', null, name), element('b', null, ability));
      arena.append(pop);
      later(ABILITY_POP_MS, () => pop.remove());
    },
    paintTrainer(half: Half, [look, partnerLook]: string[]) {
      const paint = (img: HTMLImageElement, shown: string) => {
        const src = served(`/trainers/${shown}.png`);
        if (img.getAttribute('src') !== src) img.src = src;
      };
      paint(trainerImages[half], look);
      partnerImages[half].hidden = !partnerLook;
      if (partnerLook) paint(partnerImages[half], partnerLook);
    },
    markLoser(half: Half, lost: boolean) {
      trainers[half].classList.toggle('lost', lost);
    },
    trainerShown: (half: Half) => trainers[half].classList.contains('shown'),
    async trainerSlide(half: Half, show: boolean) {
      const trainer = trainers[half];
      const away = `${TRAINER_OFFSTAGE[half]}px 0`;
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
    trainerThrow(half: Half, partner: boolean): Promise<unknown> {
      if (calm()) return Promise.resolve();
      return (partner ? partnerImages : trainerImages)[half]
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
