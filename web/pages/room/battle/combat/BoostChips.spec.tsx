import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { BoostChips } from './BoostChips.tsx';

afterEach(cleanup);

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
