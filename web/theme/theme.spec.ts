import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flush } from 'solid-js';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { chooseRetro, chooseTheme, currentTheme, parseThemeId, restoreTheme, RETRO_KEY, retroMode, THEME_KEY, THEMES } from './theme.ts';

const root = document.documentElement;
let themeColor: HTMLMetaElement;
let sheet: HTMLStyleElement;

beforeEach(() => {
  localStorage.clear();
  delete root.dataset.theme;
  delete root.dataset.retro;
  themeColor = document.createElement('meta');
  themeColor.name = 'theme-color';
  themeColor.content = '#15122a';
  sheet = document.createElement('style');
  sheet.textContent = ':root { --bg: #15122a; } [data-theme="kanto"] { --bg: #1a0b0e; }';
  document.head.append(themeColor, sheet);
});

afterEach(() => {
  themeColor.remove();
  sheet.remove();
});

test('the registry lists classic first and the nine regions with unique ids', () => {
  expect(THEMES.map((theme) => theme.id)).toEqual(['classic', 'kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos', 'alola', 'galar', 'paldea']);
  expect(THEMES.find((theme) => theme.id === 'unova')).toEqual({ id: 'unova', region: 'Teselia', games: 'Negro y Blanco' });
});

test('a stored value outside the registry, or none, falls back to classic', () => {
  expect(parseThemeId('galar')).toBe('galar');
  expect(parseThemeId('orre')).toBe('classic');
  expect(parseThemeId('')).toBe('classic');
  expect(parseThemeId(null)).toBe('classic');
});

test('restoring paints the stored theme on the root and its background on the theme-color meta', () => {
  localStorage.setItem(THEME_KEY, 'kanto');
  restoreTheme();
  flush();
  expect(root.dataset.theme).toBe('kanto');
  expect(currentTheme()).toBe('kanto');
  expect(themeColor.content).toBe('#1a0b0e');
});

test('restoring an unknown stored theme leaves the root on classic', () => {
  root.dataset.theme = 'kanto';
  localStorage.setItem(THEME_KEY, 'orre');
  restoreTheme();
  flush();
  expect(root.hasAttribute('data-theme')).toBe(false);
  expect(currentTheme()).toBe('classic');
});

test('choosing a region persists it and choosing classic drops both the key and the attribute', () => {
  chooseTheme('paldea');
  expect(localStorage.getItem(THEME_KEY)).toBe('paldea');
  expect(root.dataset.theme).toBe('paldea');
  chooseTheme('classic');
  flush();
  expect(localStorage.getItem(THEME_KEY)).toBeNull();
  expect(root.hasAttribute('data-theme')).toBe(false);
  expect(themeColor.content).toBe('#15122a');
  expect(currentTheme()).toBe('classic');
});

test('restoring with retro stored as 1 turns retro mode on', () => {
  localStorage.setItem(RETRO_KEY, '1');
  restoreTheme();
  flush();
  expect(root.dataset.retro).toBe('');
  expect(retroMode()).toBe(true);
});

test('restoring with any other stored retro value leaves retro mode off', () => {
  for (const stored of ['true', '0', 'on', '']) {
    root.dataset.retro = '';
    localStorage.setItem(RETRO_KEY, stored);
    restoreTheme();
    flush();
    expect(root.hasAttribute('data-retro')).toBe(false);
    expect(retroMode()).toBe(false);
  }
});

test('turning retro mode on persists it and turning it off drops both the key and the attribute', () => {
  chooseRetro(true);
  flush();
  expect(localStorage.getItem(RETRO_KEY)).toBe('1');
  expect(root.dataset.retro).toBe('');
  expect(retroMode()).toBe(true);
  chooseRetro(false);
  flush();
  expect(localStorage.getItem(RETRO_KEY)).toBeNull();
  expect(root.hasAttribute('data-retro')).toBe(false);
  expect(retroMode()).toBe(false);
});

test('retro mode and the theme are kept apart', () => {
  chooseTheme('johto');
  chooseRetro(true);
  chooseTheme('classic');
  expect(root.dataset.retro).toBe('');
  expect(localStorage.getItem(RETRO_KEY)).toBe('1');
  chooseRetro(false);
  chooseTheme('kanto');
  expect(root.dataset.theme).toBe('kanto');
  expect(localStorage.getItem(THEME_KEY)).toBe('kanto');
});

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), '../../public');
const publicFile = (name: string) => readFileSync(resolve(PUBLIC, name), 'utf8');

test('every region in the registry has its own block of colors in the stylesheet', () => {
  const stylesheet = publicFile('style.css');
  for (const theme of THEMES.filter((entry) => entry.id !== 'classic')) {
    expect(stylesheet).toMatch(new RegExp(`\\[data-theme="${theme.id}"\\] \\{[^}]*--bg: #[0-9a-f]{6};`));
  }
});

test('the boot script paints the stored theme before the bundle runs, under the same storage key', () => {
  localStorage.setItem(THEME_KEY, 'kanto');
  new Function(publicFile('theme-boot.js'))();
  expect(root.dataset.theme).toBe('kanto');
  expect(themeColor.content).toBe('#1a0b0e');
});

test('the boot script paints retro mode before the bundle runs, under the same storage key', () => {
  localStorage.setItem(RETRO_KEY, '1');
  new Function(publicFile('theme-boot.js'))();
  expect(root.dataset.retro).toBe('');
  delete root.dataset.retro;
  localStorage.setItem(RETRO_KEY, 'true');
  new Function(publicFile('theme-boot.js'))();
  expect(root.hasAttribute('data-retro')).toBe(false);
});

test('every font the stylesheet declares is served from public/fonts', () => {
  const sources = [...publicFile('style.css').matchAll(/@font-face \{[^}]*url\("([^"]+)"\)/g)].map((match) => match[1]);
  expect(sources.length).toBeGreaterThan(0);
  for (const source of sources) {
    expect(source).toMatch(/^\/fonts\/[^/]+\.woff2$/);
    expect(existsSync(resolve(PUBLIC, source.slice(1)))).toBe(true);
  }
});
