import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { toast, TOAST_MS } from '../state/toast.ts';
import { Toast } from './Toast.tsx';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.replaceChildren();
});

const shown = () => document.getElementById('toast')!;

test('a toast shows its message and hides itself after its time', () => {
  render(() => <Toast />);
  toast('Copiado');
  flush();
  expect(shown().textContent).toBe('Copiado');
  expect(shown().classList.contains('show')).toBe(true);
  vi.advanceTimersByTime(TOAST_MS - 1);
  flush();
  expect(shown().classList.contains('show')).toBe(true);
  vi.advanceTimersByTime(1);
  flush();
  expect(shown().classList.contains('show')).toBe(false);
});

test('a new toast restarts the timer of the one on screen', () => {
  render(() => <Toast />);
  toast('Uno');
  vi.advanceTimersByTime(TOAST_MS - 100);
  toast('Dos');
  vi.advanceTimersByTime(200);
  flush();
  expect(shown().textContent).toBe('Dos');
  expect(shown().classList.contains('show')).toBe(true);
});

test('a toast takes the nodes the legacy code builds, glyphs included', () => {
  render(() => <Toast />);
  const icon = document.createElement('svg');
  toast([icon, ' Desbloqueaste a Red']);
  flush();
  expect(shown().firstChild).toBe(icon);
  expect(shown().textContent).toBe(' Desbloqueaste a Red');
});

test('with a modal open the toast moves into it, so the top layer does not hide it, and back out after', () => {
  render(() => <Toast />);
  const dialog = document.createElement('dialog');
  dialog.setAttribute('open', '');
  document.body.append(dialog);
  toast('Equipaste Red');
  flush();
  expect(shown().parentElement).toBe(dialog);
  dialog.removeAttribute('open');
  toast('Listo');
  flush();
  expect(shown().parentElement).toBe(document.body);
});
