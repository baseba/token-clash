import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import type { FighterView, MoveView } from '../../../../api/mon.ts';
import { InfoCard } from './InfoCard.tsx';

const THUNDERBOLT: MoveView = { key: 'thunderbolt', name: 'Rayo', desc: 'Puede paralizar.', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, priority: 0, kind: 'attack' };
const QUICK_ATTACK: MoveView = { key: 'quick-attack', name: 'Ataque Rápido', desc: '', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 30, priority: 1, kind: 'attack', contact: true };
const SWIFT: MoveView = { key: 'swift', name: 'Rapidez', desc: 'Nunca falla.', type: 'normal', category: 'special', power: 60, accuracy: null, pp: 20, priority: 0, kind: 'attack' };

const SPARKY: FighterView = {
  name: 'Sparky',
  speciesName: 'Pikachu',
  sprite: '25',
  shiny: true,
  rarity: 'rare',
  level: 50,
  types: ['electric'],
  gender: 'male',
  abilityInfo: { name: 'Electricidad Estática', desc: 'Puede paralizar al contacto.' },
  stats: { hp: 100, atk: 80, def: 50, satk: 70, sdef: 60, spd: 120 },
  hp: 45,
  boosts: { atk: 2, spd: -1 },
  status: 'par',
  volatiles: { confusion: true },
  moves: [THUNDERBOLT, QUICK_ATTACK, SWIFT],
  natureInfo: { key: 'adamant', name: 'Firme', up: 'atk', down: 'satk' },
  speciesBase: { hp: 35, atk: 55, def: 40, satk: 50, sdef: 50, spd: 90 },
  evs: { atk: 252, spd: 2 },
};

afterEach(cleanup);

const sectionTitled = (card: Element, title: string) => [...card.querySelectorAll('section')].find((section) => section.querySelector('h3')?.textContent === title)!;

test('your own fighter shows exact HP, its stats with boosts and nature, and every move', () => {
  const card = render(() => <InfoCard fighter={SPARKY} own owner="Ash" close={() => undefined} />).container.querySelector('.info-card')!;
  expect(card.querySelector('h2')?.textContent).toBe(' Sparky ♂');
  expect(card.querySelector('h2 svg.g-sparkle')?.getAttribute('aria-label')).toBe('Shiny');
  expect(card.querySelector('header .muted.small')?.textContent).toBe('Pikachu · Nv 50 · de Ash');
  expect(card.querySelector('header .els')?.textContent).toBe('Eléctrico');
  expect(card.querySelector('.info-sprite .creature.is-shiny')).not.toBeNull();
  expect(sectionTitled(card, 'PS').querySelector('p')?.textContent).toBe('45 / 100 PV (45%)');
  expect([...card.querySelectorAll('.cond-row')].map((row) => [row.className, row.querySelector('b')?.textContent])).toEqual([
    ['cond-row par', 'Paralizado'],
    ['cond-row confusion', 'Confuso'],
  ]);
  expect([...card.querySelectorAll('.boost-list .boost')].map((chip) => chip.textContent)).toEqual(['▲ataque +2 (×2)', '▼velocidad -1 (×0.67)']);
  const nature = card.querySelector<HTMLElement>('.stats-head .nature-tag')!;
  expect(nature.textContent).toBe('Firme▲Atq▼AtE');
  expect(nature.dataset.tip).toBe('Naturaleza Firme: +10 % Ataque, −10 % At. Esp.');
  const stats = [...card.querySelectorAll<HTMLElement>('.info-stats > span')];
  expect(stats.map((stat) => [stat.className, stat.querySelector('b')?.textContent, stat.querySelector('.stat-name')?.textContent, stat.querySelector('.ev-gain')?.textContent ?? null])).toEqual([
    ['', '100', 'PS', null],
    ['up nat-up', '160 ▲', 'Ataque▲', '(+63)'],
    ['', '50', 'Defensa', null],
    ['nat-down', '70', 'At. Esp.▼', null],
    ['', '60', 'Def. Esp.', null],
    ['down', '80 ▼', 'Velocidad', null],
  ]);
  expect(stats[1].dataset.tip).toBe('Base 55 · EVs 252 (+63) · naturaleza +10 % · 80 sin cambios · ×2');
  expect(stats[0].hasAttribute('class')).toBe(false);
  const moves = [...card.querySelectorAll('.info-moves > li')];
  expect(moves.map((move) => move.querySelector('.mv-head b')?.textContent)).toEqual(['Rayo', 'Ataque Rápido', 'Rapidez']);
  expect([...moves[1].querySelectorAll('.mv-stats > span')].map((stat) => stat.textContent)).toEqual([' Físico · Poder 40', ' Precisión 100%', 'PP 30', ' Va primero']);
  expect(moves[1].querySelector('.mv-desc')?.textContent).toBe('Ataca primero. Hace contacto.');
  expect(moves[2].querySelectorAll('.mv-stats > span')[1].textContent).toBe(' Siempre acierta');
  expect(sectionTitled(card, 'Habilidad').querySelector('.ability')?.textContent).toBe('Electricidad Estática');
});

test('a rival shows HP as a percentage, no stats, and fills unseen moves with ???', () => {
  const card = render(() => <InfoCard fighter={{ ...SPARKY, name: 'Pikachu', shiny: false, gender: null, moves: [THUNDERBOLT], boosts: {}, status: null, volatiles: {}, abilityInfo: null }} own={false} owner="Gary" close={() => undefined} />).container.querySelector('.info-card')!;
  expect(card.querySelector('h2')?.textContent).toBe('Pikachu ∅');
  expect(card.querySelector('h2 .gender.none')?.getAttribute('data-tip')).toBe('Sin género: Atracción no le afecta ni la puede usar.');
  expect(card.querySelector('header .muted.small')?.textContent).toBe('Nv 50 · de Gary');
  expect(sectionTitled(card, 'PS').querySelector('p')?.textContent).toBe('45%');
  expect(sectionTitled(card, 'Estado').querySelector('p.muted')?.textContent).toBe('Sin problemas de estado.');
  expect(sectionTitled(card, 'Cambios de características').querySelector('p.muted')?.textContent).toBe('Sin cambios.');
  expect(card.querySelector('.info-stats')).toBeNull();
  expect(sectionTitled(card, 'Habilidad').textContent).toBe('HabilidadDesconocidaNo sabes su habilidad hasta que se active en combate.');
  expect([...sectionTitled(card, 'Movimientos vistos').querySelectorAll('li')].map((move) => (move.className === 'muted' ? move.textContent : move.querySelector('b')?.textContent))).toEqual(['Rayo', '???', '???', '???']);
});

test('an inert ability shows why, and the close button closes', () => {
  const close = vi.fn();
  const view = render(() => <InfoCard fighter={{ ...SPARKY, abilityInfo: { name: 'Levitación', desc: 'Flota.', inert: 'Gravedad la anula.' } }} own owner="Ash" close={close} />);
  expect([...sectionTitled(view.container, 'Habilidad').querySelectorAll('p')].map((line) => line.textContent)).toEqual(['Levitación', 'Flota.', 'Gravedad la anula.']);
  const button = view.container.querySelector<HTMLButtonElement>('button.info-close')!;
  expect([button.getAttribute('aria-label'), button.textContent]).toEqual(['Cerrar', '×']);
  fireEvent.click(button);
  expect(close).toHaveBeenCalledOnce();
});

test('updating fighter nature flips raised and lowered stat marks reactively', () => {
  const [fighter, setFighter] = createSignal<FighterView>(SPARKY);
  const view = render(() => <InfoCard fighter={fighter()} own owner="Ash" close={() => undefined} />);
  const markAt = (index: number) => {
    const stat = view.container.querySelectorAll<HTMLElement>('.info-stats > span')[index];
    const mark = stat.querySelector('em.nat-mark');
    return [stat.className, mark?.className ?? null, mark?.getAttribute('aria-label') ?? null, mark?.textContent ?? null];
  };
  expect(markAt(1)).toEqual(['up nat-up', 'nat-mark up', 'sube por naturaleza', '▲']);
  expect(markAt(3)).toEqual(['nat-down', 'nat-mark down', 'baja por naturaleza', '▼']);

  setFighter({ ...SPARKY, natureInfo: { key: 'modest', name: 'Modesta', up: 'satk', down: 'atk' } });
  flush();
  expect(markAt(1)).toEqual(['up nat-down', 'nat-mark down', 'baja por naturaleza', '▼']);
  expect(markAt(3)).toEqual(['nat-up', 'nat-mark up', 'sube por naturaleza', '▲']);
});
