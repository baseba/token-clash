import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { AbilityChip } from './AbilityChip.tsx';
import { BoostChips } from './BoostChips.tsx';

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

test('boost chips list only the changed stats, in stat order, with arrow, stage and multiplier', () => {
  const view = render(() => <BoostChips boosts={{ spd: -1, atk: 2, def: 0, acc: 1 }} />);
  const chips = [...view.container.querySelectorAll<HTMLElement>('span.boost')];
  expect(chips.map((chip) => [chip.className, chip.textContent, chip.dataset.tip, chip.getAttribute('tabindex')])).toEqual([
    ['boost up', '▲ATQ +2', 'Ataque +2: sube a ×2', '0'],
    ['boost down', '▼VEL -1', 'Velocidad -1: baja a ×0.67', '0'],
    ['boost up', '▲PRE +1', 'Precisión +1: sube a ×1.33', '0'],
  ]);
  expect(chips[0].querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
});

test('long boost chips spell out the stat and the multiplier, and no boosts draw nothing', () => {
  const chip = render(() => <BoostChips boosts={{ satk: 1 }} long />).container.querySelector('span.boost')!;
  expect(chip.textContent).toBe('▲ataque especial +1 (×1.5)');
  expect(render(() => <BoostChips boosts={undefined} />).container.innerHTML).toBe('');
});
