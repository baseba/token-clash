import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import type { MonView } from '../lib/mon.ts';
import { MonCard } from './MonCard.tsx';

const SPARKY: MonView = {
  name: 'Sparky',
  speciesName: 'Pikachu',
  sprite: '25',
  shiny: true,
  rarity: 'rare',
  level: 42,
  types: ['electric'],
  gender: 'female',
  abilityInfo: { name: 'Electricidad Estática', desc: 'Puede paralizar al contacto.' },
  stats: { hp: 110, atk: 70, def: 50, satk: 65, sdef: 60, spd: 110 },
};

afterEach(cleanup);

const cardOf = (view: { container: HTMLElement }) => view.container.querySelector<HTMLElement>('div.mon')!;

test('a card shows sprite, nickname with species, gender, types, level, rarity and ability, in the legacy order', () => {
  const card = cardOf(render(() => <MonCard mon={SPARKY} />));
  expect(card.className).toBe('mon shiny-card');
  expect([...card.children].map((child) => child.className)).toEqual(['shiny', '', 'nm', 'meta', 'ab-line']);
  expect(card.querySelector('.shiny')?.getAttribute('data-tip')).toBe('Shiny');
  expect(card.querySelector('.shiny svg.g-sparkle')).not.toBeNull();
  expect(card.children[1].querySelector('.creature.is-shiny > img')).not.toBeNull();
  const name = card.querySelector('.nm')!;
  expect(name.getAttribute('title')).toBe('Sparky (Pikachu)');
  expect(name.textContent).toBe('Sparky♀');
  expect(name.querySelector('.gender.female')?.getAttribute('aria-label')).toBe('Hembra');
  expect([...card.querySelector('.meta')!.children].map((child) => child.textContent)).toEqual(['Eléctrico', 'Nv 42', 'Rara']);
  expect(card.querySelector('.ab-line .ability')?.textContent).toBe('Electricidad Estática');
  expect(card.hasAttribute('role')).toBe(false);
  expect(card.hasAttribute('tabindex')).toBe(false);
});

test('a card without nickname titles itself by name, and can hide the rarity and show the six stats', () => {
  const card = cardOf(render(() => <MonCard mon={{ ...SPARKY, name: 'Pikachu', shiny: false, gender: null, abilityInfo: null }} rarity={false} stats />));
  expect(card.className).toBe('mon');
  expect(card.querySelector('.nm')?.getAttribute('title')).toBe('Pikachu');
  expect(card.querySelector('.nm .gender')).toBeNull();
  expect(card.querySelectorAll('.meta > span:not(.els)').length).toBe(1);
  expect(card.querySelector('.ab-line')).toBeNull();
  expect([...card.querySelectorAll('.stats > span')].map((stat) => stat.textContent)).toEqual(['110PV', '70ATQ', '50DEF', '65AT.E', '60DF.E', '110VEL']);
});

test('a clickable card is a toggle button that answers to click, Enter and Space', () => {
  const onClick = vi.fn();
  const card = cardOf(render(() => <MonCard mon={SPARKY} picked label="Elegir a Sparky" sfx="pick" class="slot" badge="1" onClick={onClick} />));
  expect(card.className).toBe('mon shiny-card picked slot');
  expect([card.getAttribute('role'), card.getAttribute('tabindex'), card.getAttribute('aria-pressed'), card.getAttribute('aria-label'), card.dataset.sfx]).toEqual(['button', '0', 'true', 'Elegir a Sparky', 'pick']);
  expect(card.firstElementChild?.outerHTML).toBe('<span class="badge">1</span>');
  fireEvent.click(card);
  fireEvent.keyDown(card, { key: 'Enter' });
  fireEvent.keyDown(card, { key: ' ' });
  fireEvent.keyDown(card, { key: 'a' });
  expect(onClick).toHaveBeenCalledTimes(3);
});

test('the nickname button edits without picking the card', () => {
  const onClick = vi.fn();
  const onEdit = vi.fn();
  const view = render(() => <MonCard mon={SPARKY} onClick={onClick} onEdit={onEdit} extra={<p class="extra">más</p>} />);
  const edit = view.container.querySelector<HTMLButtonElement>('button.edit')!;
  expect(edit.dataset.tip).toBe('Ponerle apodo');
  expect(edit.getAttribute('aria-label')).toBe('Apodo para Sparky');
  expect(edit.previousElementSibling?.className).toBe('extra');
  fireEvent.click(edit);
  expect(onEdit).toHaveBeenCalledOnce();
  expect(onClick).not.toHaveBeenCalled();
});
