import { afterEach, expect, test } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { types } from '../../served.ts';
import { CollectionBar, matchesRoster, NO_ROSTER_FILTER, RosterFilters, type RosterFilter } from './RosterFilters.tsx';

const ROSTER = [
  { name: 'Sparky', speciesName: 'Pikachu', types: ['electric'], shiny: true },
  { name: 'Charizard', speciesName: 'Charizard', types: ['fire', 'flying'], shiny: false },
  { name: 'Bubbles', speciesName: 'Squirtle', types: ['water'], shiny: false },
];

afterEach(cleanup);

test('a filter matches by name or species, by type and by shiny, and no filter matches everyone', () => {
  const names = (filter: Partial<RosterFilter>) => ROSTER.filter((mon) => matchesRoster({ ...NO_ROSTER_FILTER, ...filter }, mon)).map((mon) => mon.name);
  expect(names({})).toEqual(['Sparky', 'Charizard', 'Bubbles']);
  expect(names({ query: 'pika' })).toEqual(['Sparky']);
  expect(names({ query: 'bub' })).toEqual(['Bubbles']);
  expect(names({ type: 'flying' })).toEqual(['Charizard']);
  expect(names({ shiny: 'shiny' })).toEqual(['Sparky']);
  expect(names({ shiny: 'plain', type: 'water' })).toEqual(['Bubbles']);
});

test('the filters are a search box and two selects, labeled for screen readers, with every type in order', () => {
  const view = render(() => <RosterFilters onChange={() => undefined} />);
  const box = view.container.querySelector('.coll-filters')!;
  const search = box.querySelector<HTMLInputElement>('label.search-field > input[type="search"]')!;
  expect(box.querySelector('label.search-field > svg.g-search')).not.toBeNull();
  expect([search.placeholder, search.getAttribute('aria-label')]).toEqual(['Buscar por nombre…', 'Buscar Pokémon']);
  const [typeSelect, shinySelect] = box.querySelectorAll('select');
  expect(typeSelect.getAttribute('aria-label')).toBe('Filtrar por tipo');
  expect([...typeSelect.options].map((option) => option.value)).toEqual(['', ...Object.keys(types.TYPES)]);
  expect(typeSelect.options[0].textContent).toBe('Todos los tipos');
  expect(shinySelect.getAttribute('aria-label')).toBe('Filtrar shiny');
  expect([...shinySelect.options].map((option) => [option.value, option.textContent])).toEqual([
    ['', 'Shiny y normales'],
    ['shiny', 'Solo shiny'],
    ['plain', 'Solo normales'],
  ]);
});

test('typing and choosing narrow the list, even several changes before a repaint, and the bar counts what is shown out of the total', () => {
  const view = render(() => {
    const [filter, setFilter] = createSignal(NO_ROSTER_FILTER);
    const shown = () => ROSTER.filter((mon) => matchesRoster(filter(), mon)).length;
    return <CollectionBar onChange={setFilter} shown={shown()} total={ROSTER.length} />;
  });
  const count = () => view.container.querySelector('.coll-bar > .coll-count')!.textContent;
  expect(view.container.querySelector('.coll-bar > .coll-filters')).not.toBeNull();
  expect(count()).toBe('3 Pokémon');
  fireEvent.input(view.container.querySelector('input')!, { target: { value: '  CHAR ' } });
  flush();
  expect(count()).toBe('1 de 3');
  const [typeSelect, shinySelect] = view.container.querySelectorAll('select');
  fireEvent.change(typeSelect, { target: { value: 'water' } });
  flush();
  expect(count()).toBe('0 de 3');
  fireEvent.input(view.container.querySelector('input')!, { target: { value: '' } });
  fireEvent.change(shinySelect, { target: { value: 'plain' } });
  flush();
  expect(count()).toBe('1 de 3');
});
