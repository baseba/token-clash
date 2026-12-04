import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { AbilityChip } from './AbilityChip.tsx';

afterEach(cleanup);

test('an ability chip is focusable and explains itself in its tooltip', () => {
  const chip = render(() => <AbilityChip info={{ name: 'Intimidación', desc: 'Baja el ataque del rival.' }} />).container.querySelector<HTMLElement>('span.ability')!;
  expect(chip.className).toBe('ability');
  expect(chip.textContent).toBe('Intimidación');
  expect(chip.getAttribute('tabindex')).toBe('0');
  expect(chip.dataset.tip).toBe('Baja el ataque del rival.');
  expect(chip.hasAttribute('data-tip-note')).toBe(false);
});

test('an inert ability is greyed out and says why in the tooltip note', () => {
  const chip = render(() => <AbilityChip info={{ name: 'Levitación', desc: 'Inmune a Tierra.', inert: 'Gravedad la anula.' }} />).container.querySelector<HTMLElement>('span.ability')!;
  expect(chip.className).toBe('ability inert');
  expect(chip.dataset.tipNote).toBe('Gravedad la anula.');
  expect(render(() => <AbilityChip info={null} />).container.innerHTML).toBe('');
});
