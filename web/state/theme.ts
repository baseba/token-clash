import { createSignal } from 'solid-js';
import { storage } from './storage.ts';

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

const [currentTheme, setCurrentTheme] = createSignal<ThemeId>(DEFAULT_THEME);

export { currentTheme };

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

export function restoreTheme(): void {
  paint(parseThemeId(storage.getItem(THEME_KEY)));
}

export function chooseTheme(id: ThemeId): void {
  storage.setItem(THEME_KEY, id === DEFAULT_THEME ? null : id);
  paint(id);
}
