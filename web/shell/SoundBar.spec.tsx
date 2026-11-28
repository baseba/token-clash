import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { music } from '../state/audio.ts';
import { SoundBar } from './SoundBar.tsx';

const settle = async () => {
  flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
};

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

beforeEach(() => {
  music.setMuted(false);
  music.setVolume('music', 0.5);
  music.setVolume('sfx', 0.15);
  music.setRadio(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function mountSoundBar() {
  const view = render(() => <SoundBar />);
  await settle();
  const q = <E extends Element>(selector: string) => view.container.querySelector<E>(selector)!;
  return { view, q };
}

test('the mixer opens from its button and closes with a click outside or Escape', async () => {
  const { q } = await mountSoundBar();
  const toggle = q<HTMLButtonElement>('button[aria-label="Mezclador de sonido"]');
  expect(q<HTMLElement>('.mixer').hidden).toBe(true);
  fireEvent.click(toggle);
  await settle();
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(q<HTMLElement>('.mixer').hidden).toBe(false);
  fireEvent.click(q('.mixer .mix-title'));
  await settle();
  expect(q<HTMLElement>('.mixer').hidden).toBe(false);
  fireEvent.click(document.body);
  await settle();
  expect(q<HTMLElement>('.mixer').hidden).toBe(true);
  fireEvent.click(toggle);
  fireEvent.keyDown(document, { key: 'Escape' });
  await settle();
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
});

test('a volume slider sets the player and its percentage, and raising it unmutes', async () => {
  const { q } = await mountSoundBar();
  const slider = q<HTMLInputElement>('input[aria-label="Volumen de música de fondo"]');
  expect(slider.value).toBe('50');
  fireEvent.click(q('.mix-mute input[type="checkbox"]'));
  await settle();
  expect(music.muted).toBe(true);
  expect(slider.disabled).toBe(true);
  expect(q('.sound-btn[data-sfx="none"] svg').getAttribute('class')).toBe('glyph g-mute');
  slider.disabled = false;
  slider.value = '80';
  fireEvent.input(slider);
  await settle();
  expect(music.volume('music')).toBe(0.8);
  expect(slider.parentElement?.querySelector('.mix-value')?.textContent).toBe('80%');
  expect(music.muted).toBe(false);
  expect(q<HTMLInputElement>('.mix-mute input[type="checkbox"]').checked).toBe(false);
  expect(q('.sound-btn[data-sfx="none"] svg').getAttribute('class')).toBe('glyph g-sound');
});

test('silencing both channels shows the muted icon without muting', async () => {
  const { q } = await mountSoundBar();
  for (const label of ['música de fondo', 'combate']) {
    const slider = q<HTMLInputElement>(`input[aria-label="Volumen de ${label}"]`);
    slider.value = '0';
    fireEvent.input(slider);
  }
  await settle();
  expect(music.muted).toBe(false);
  expect(q('.sound-btn[data-sfx="none"] svg').getAttribute('class')).toBe('glyph g-mute');
});

test('the radio opens on its tracks, filters them, and plays the one picked', async () => {
  const { q, view } = await mountSoundBar();
  const radioButton = q<HTMLButtonElement>('button.radio-btn');
  expect(radioButton.dataset.tip).toBe('Radio');
  fireEvent.click(radioButton);
  await settle();
  const dialog = q<HTMLDialogElement>('dialog.radio-dlg');
  expect(dialog.open).toBe(true);
  expect(q('.seg-item[data-tab="tracks"]').getAttribute('aria-pressed')).toBe('true');
  const count = () => Number(q('.radio-filters .muted.small').textContent?.split(' ')[0]);
  const all = count();
  expect(view.container.querySelectorAll('.radio-list .radio-item').length).toBe(all);
  const search = q<HTMLInputElement>('input[aria-label="Buscar canción"]');
  search.value = 'zzzz no existe';
  fireEvent.input(search);
  await settle();
  expect(count()).toBe(0);
  expect(q('.radio-list p.muted').textContent).toBe('Ninguna canción coincide con el filtro.');
  search.value = '';
  fireEvent.input(search);
  const kind = q<HTMLSelectElement>('select[aria-label="Tipo de canción"]');
  kind.value = 'battle';
  fireEvent.change(kind);
  await settle();
  expect(count()).toBeGreaterThan(0);
  expect(count()).toBeLessThan(all);
  const first = q<HTMLButtonElement>('.radio-list .radio-item');
  const title = first.querySelector('.radio-title')?.textContent;
  fireEvent.click(first);
  await settle();
  expect(music.radio).not.toBeNull();
  expect(q('.radio-list .radio-item').classList.contains('is-on')).toBe(true);
  expect(q('.radio-list .radio-item').getAttribute('aria-selected')).toBe('true');
  expect(radioButton.classList.contains('on')).toBe(true);
  expect(radioButton.dataset.tip).toBe(`Radio: ${title}`);
  expect(q('.radio-now b').textContent).toBe(title);
  fireEvent.click(q('.radio-now .btn.danger'));
  await settle();
  expect(music.radio).toBeNull();
  expect(radioButton.dataset.tip).toBe('Radio');
});

test('the radio tabs switch panes and the stations tab loads the stations on air', async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify({ stations: [{ ownerId: 'u2', ownerName: 'Misty', name: 'Radio Celeste', listeners: 2, nowPlaying: null, queue: [] }] }), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const { q } = await mountSoundBar();
  fireEvent.click(q('button.radio-btn'));
  await settle();
  fireEvent.click(q('.seg-item[data-tab="stations"]'));
  await settle();
  await settle();
  expect(fetch).toHaveBeenCalledWith('/api/radio/stations', expect.anything());
  expect(q('.seg-item[data-tab="stations"]').getAttribute('aria-pressed')).toBe('true');
  expect(q<HTMLElement>('.radio-body > .radio-tab').hidden).toBe(true);
  expect(q<HTMLElement>('.radio-body > .station-panel').hidden).toBe(false);
  expect(q('.station-row .radio-title').textContent).toBe('Radio Celeste');
  fireEvent.click(q('.seg-item[data-tab="mine"]'));
  await settle();
  expect(q<HTMLElement>('.radio-body > .station-panel').hidden).toBe(true);
  expect(q('.radio-body > .radio-tab:last-child .station-panel .muted').textContent).toBe('Importa tu equipo para abrir tu propia estación.');
  fireEvent.click(q('button[aria-label="Cerrar"]'));
  await settle();
  expect(q<HTMLDialogElement>('dialog.radio-dlg').open).toBe(false);
});
