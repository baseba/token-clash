import { createSignal } from 'solid-js';
import { storage } from '../state/storage.ts';

export const THEMES = [
  { id: 'classic', region: 'Clásico', games: 'Token Clash' },
  { id: 'kanto', region: 'Kanto', games: 'Rojo y Azul' },
  { id: 'johto', region: 'Johto', games: 'Oro y Plata' },
  { id: 'hoenn', region: 'Hoenn', games: 'Rubí y Zafiro' },
  { id: 'sinnoh', region: 'Sinnoh', games: 'Diamante y Perla' },
  { id: 'unova', region: 'Teselia', games: 'Negro y Blanco' },
  { id: 'kalos', region: 'Kalos', games: 'X e Y' },
  { id: 'alola', region: 'Alola', games: 'Sol y Luna' },
  { id: 'galar', region: 'Galar', games: 'Espada y Escudo' },
  { id: 'paldea', region: 'Paldea', games: 'Escarlata y Púrpura' },
] as const;

export type Theme = (typeof THEMES)[number];
export type ThemeId = Theme['id'];

export const DEFAULT_THEME: ThemeId = 'classic';
export const THEME_KEY = 'tc_theme';
export const RETRO_KEY = 'tc_retro';

const [currentTheme, setCurrentTheme] = createSignal<ThemeId>(DEFAULT_THEME);
const [retroMode, setRetroMode] = createSignal(false);

export { currentTheme, retroMode };

export function parseThemeId(stored: string | null): ThemeId {
  return THEMES.find((theme) => theme.id === stored)?.id ?? DEFAULT_THEME;
}

function paint(id: ThemeId): void {
  const root = document.documentElement;
  if (id === DEFAULT_THEME) delete root.dataset.theme;
  else root.dataset.theme = id;
  const background = getComputedStyle(root).getPropertyValue('--bg').trim();
  if (background) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
  setCurrentTheme(id);
}

function paintRetro(on: boolean): void {
  const root = document.documentElement;
  if (on) root.dataset.retro = '';
  else delete root.dataset.retro;
  setRetroMode(on);
}

export function restoreTheme(): void {
  paint(parseThemeId(storage.getItem(THEME_KEY)));
  paintRetro(storage.getItem(RETRO_KEY) === '1');
}

export function chooseTheme(id: ThemeId): void {
  storage.setItem(THEME_KEY, id === DEFAULT_THEME ? null : id);
  paint(id);
}

export function chooseRetro(on: boolean): void {
  storage.setItem(RETRO_KEY, on ? '1' : null);
  paintRetro(on);
}
