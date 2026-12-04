import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { flush } from 'solid-js';
import { toastState } from '../state/toast.ts';
import { copy, writeClipboard } from './clipboard.ts';

function secureClipboard(clipboard: Partial<Clipboard>) {
  vi.stubGlobal('isSecureContext', true);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
}

function selectionCopy(succeeds: boolean) {
  const copied: Record<string, string> = {};
  const execCommand = vi.fn(() => {
    const event = new Event('copy', { cancelable: true }) as ClipboardEvent;
    Object.defineProperty(event, 'clipboardData', { value: { setData: (type: string, data: string) => (copied[type] = data) } });
    document.dispatchEvent(event);
    return succeeds;
  });
  Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
  return { copied, execCommand };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(document, 'execCommand');
});

test('on a secure page the plain text goes through the async clipboard', async () => {
  const writeText = vi.fn(async () => undefined);
  secureClipboard({ writeText });
  expect(await writeClipboard('hola')).toBe(true);
  expect(writeText).toHaveBeenCalledWith('hola');
});

test('with html the clipboard gets both the plain and the rich version', async () => {
  const write = vi.fn(async (_items: ClipboardItem[]) => undefined);
  vi.stubGlobal('ClipboardItem', class {
    constructor(readonly parts: Record<string, Blob>) {}
  });
  secureClipboard({ write });
  expect(await writeClipboard('hola', '<b>hola</b>')).toBe(true);
  const [[items]] = write.mock.calls;
  const parts = (items[0] as unknown as { parts: Record<string, Blob> }).parts;
  expect(Object.keys(parts)).toEqual(['text/plain', 'text/html']);
  expect(await parts['text/html'].text()).toBe('<b>hola</b>');
});

test('when the async clipboard refuses, it copies through a hidden selection with both versions, and leaves no trace', async () => {
  secureClipboard({ writeText: vi.fn(async () => Promise.reject(new Error('denied'))) });
  const { copied } = selectionCopy(true);
  expect(await writeClipboard('hola', '<b>hola</b>')).toBe(true);
  expect(copied).toEqual({ 'text/plain': 'hola', 'text/html': '<b>hola</b>' });
  expect(document.querySelector('textarea')).toBeNull();
});

test('on an insecure page it goes straight to the selection copy', async () => {
  vi.stubGlobal('isSecureContext', false);
  const { copied, execCommand } = selectionCopy(true);
  expect(await writeClipboard('link')).toBe(true);
  expect(execCommand).toHaveBeenCalledWith('copy');
  expect(copied).toEqual({ 'text/plain': 'link' });
});

test('copy tells the player whether it worked', async () => {
  vi.stubGlobal('isSecureContext', false);
  selectionCopy(true);
  await copy('link', 'Link copiado');
  flush();
  expect(toastState().message).toBe('Link copiado');
  selectionCopy(false);
  await copy('link');
  flush();
  expect(toastState().message).toBe('No pude copiar; selecciónalo a mano');
});
