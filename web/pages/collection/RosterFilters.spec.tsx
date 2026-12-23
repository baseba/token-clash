import { afterEach, expect, test } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { types } from '../../served.ts';
import { CollectionBar, matchesRoster, NO_ROSTER_FILTER, type RosterFilter } from './RosterFilters.tsx';

const ROSTER = [
  { name: 'Sparky', speciesName: 'Pikachu', types: ['electric'], shiny: true, dex: 25 },
  { name: 'Charizard', speciesName: 'Charizard', types: ['fire', 'flying'], shiny: false, dex: 6 },
  { name: 'Bubbles', speciesName: 'Squirtle', types: ['water'], shiny: false, dex: 7 },
];

afterEach(cleanup);

test('a filter matches by name or species, by type and by shiny, and no filter matches everyone', () => {
  const names = (filter: Partial<RosterFilter>) => ROSTER.filter((mon) => matchesRoster({ ...NO_ROSTER_FILTER, ...filter }, mon)).map((mon) => mon.name);
  expect(names({})).toEqual(['Sparky', 'Charizard', 'Bubbles']);
  expect(names({ query: 'pika' })).toEqual(['Sparky']);
  expect(names({ query: 'bub' })).toEqual(['Bubbles']);
  expect(names({ query: '#25' })).toEqual(['Sparky']);
  expect(names({ type: 'flying' })).toEqual(['Charizard']);
  expect(names({ query: '  BUB ' })).toEqual(['Bubbles']);
  expect(names({ shiny: true })).toEqual(['Sparky']);
  expect(names({ shiny: true, type: 'water' })).toEqual([]);
});

function mountBar() {
  const view = render(() => {
    const [filter, setFilter] = createSignal(NO_ROSTER_FILTER);
    const shown = () => ROSTER.filter((mon) => matchesRoster(filter(), mon)).length;
    return <CollectionBar filter={filter()} onChange={setFilter} shown={shown()} total={ROSTER.length} />;
  });
  const button = (label: string) => [...view.container.querySelectorAll('button')].find((candidate) => candidate.textContent === label);
  return { box: view.container, button, count: () => view.container.querySelector('.coll-count')!.textContent };
}

test('the filters are a search box, two selects and three toggles, labeled for screen readers, with every type in order', () => {
  const { box } = mountBar();
  const search = box.querySelector<HTMLInputElement>('label.search-field > input[type="search"]')!;
  expect([search.placeholder, search.getAttribute('aria-label')]).toEqual(['Buscar por nombre o número…', 'Buscar Pokémon']);
  const [typeSelect, orderSelect] = box.querySelectorAll('select');
  expect(typeSelect.getAttribute('aria-label')).toBe('Filtrar por tipo');
  expect([...typeSelect.options].map((option) => option.value)).toEqual(['', ...Object.keys(types.TYPES)]);
  expect([...orderSelect.options].map((option) => option.value)).toEqual(['number', 'name', 'stats']);
  expect([...box.querySelectorAll('button')].map((toggle) => [toggle.textContent, toggle.getAttribute('aria-pressed')])).toEqual([
    ['En tu equipo', 'false'],
    ['Con variantes', 'false'],
    ['Shiny', 'false'],
  ]);
});

test('the filters combine, the bar counts what is shown, and clearing them keeps the order', () => {
  const { box, button, count } = mountBar();
  const [typeSelect, orderSelect] = box.querySelectorAll('select');
  expect(count()).toBe('3 Pokémon');
  fireEvent.change(orderSelect, { target: { value: 'name' } });
  flush();
  expect(button('Limpiar filtros')).toBeUndefined();
  fireEvent.input(box.querySelector('input')!, { target: { value: '  PIKA ' } });
  fireEvent.click(button('Shiny')!);
  flush();
  expect(count()).toBe('1 de 3');
  expect(button('Shiny')!.getAttribute('aria-pressed')).toBe('true');
  fireEvent.change(typeSelect, { target: { value: 'water' } });
  flush();
  expect(count()).toBe('0 de 3');
  fireEvent.click(button('Limpiar filtros')!);
  flush();
  expect(count()).toBe('3 Pokémon');
  expect([box.querySelector('input')!.value, typeSelect.value, orderSelect.value]).toEqual(['', '', 'name']);
});
