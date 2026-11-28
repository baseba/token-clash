import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { types } from '../served.ts';
import { TypeChip, TypeChips } from './TypeChips.tsx';

afterEach(cleanup);

test('each type is a chip in its color with its Spanish label, inside one group', () => {
  const group = render(() => <TypeChips types={['fire', 'flying']} />).container.querySelector('.els')!;
  const chips = [...group.querySelectorAll<HTMLElement>('span.el')];
  expect(chips.map((chip) => chip.textContent)).toEqual(['Fuego', 'Volador']);
  const probe = document.createElement('span');
  probe.style.background = types.TYPES.fire.color;
  expect(chips[0].style.background).toBe(probe.style.background);
});

test('an unknown type keeps its key on a grey chip, and a missing one draws nothing', () => {
  const chip = render(() => <TypeChip type="shadow" />).container.querySelector<HTMLElement>('span.el')!;
  expect(chip.textContent).toBe('shadow');
  expect(chip.style.background).toBe('rgb(144, 153, 161)');
  expect(render(() => <TypeChip type={null} />).container.innerHTML).toBe('');
  expect(render(() => <TypeChips types={undefined} />).container.innerHTML).toBe('<span class="els"></span>');
});
