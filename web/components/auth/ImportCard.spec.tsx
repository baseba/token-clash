import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { savestore } from '../../served.ts';
import { forgetSession, me, setMe, token } from '../../state/session.ts';
import { toastState } from '../../state/toast.ts';
import { ImportCard, SAVE_MAX_BYTES } from './ImportCard.tsx';

const ASH = { id: 'u1', name: 'Ash', avatar: 'red', frame: null, wins: 3, losses: 1, hasPassword: true, rosterSize: 6, shinies: 0, totalTokens: 0, team: [], aiLevels: [], roster: [] };
const KEY = 'abcdefghijklmnopqrstuvwxyz012345';
const SAVE = '{"pokemon":[]}';

function inMemoryIndexedDB() {
  const stores = new Map<string, Map<IDBValidKey, unknown>>();
  const soon = (callback: () => void) => setTimeout(callback, 0);
  const database = {
    createObjectStore: (name: string) => stores.set(name, new Map()),
    transaction: (name: string) => {
      const store = stores.get(name)!;
      const transaction: { oncomplete?: () => void; objectStore: () => unknown } = {
        objectStore: () => ({
          put: (value: unknown, key: IDBValidKey) => (store.set(key, value), { result: key }),
          get: (key: IDBValidKey) => ({ result: store.get(key) }),
        }),
      };
      soon(() => transaction.oncomplete?.());
      return transaction;
    },
  };
  return {
    open: () => {
      const request: { result?: typeof database; onupgradeneeded?: () => void; onsuccess?: () => void } = {};
      soon(() => {
        request.result = database;
        if (!stores.size) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };
}

function answering(status: number, body: unknown) {
  const fetch = vi.fn(async (_path: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => {
  forgetSession();
  vi.stubGlobal('indexedDB', inMemoryIndexedDB());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mountImport(props: { compact?: boolean } = {}) {
  const onDone = vi.fn();
  const view = render(() => <ImportCard onDone={onDone} compact={props.compact} />);
  const card = view.container.querySelector<HTMLElement>('div.card')!;
  const fileInput = card.querySelector<HTMLInputElement>('input[type="file"]')!;
  const drop = card.querySelector<HTMLElement>('.drop')!;
  const problem = card.querySelector<HTMLElement>('p.error')!;
  const fill = (selector: string, value: string) => fireEvent.input(card.querySelector(selector)!, { target: { value } });
  const choose = (file: File) => fireEvent.change(fileInput, { target: { files: [file] } });
  return { card, fileInput, drop, problem, fill, choose, onDone };
}

const saveFile = (text = SAVE) => new File([text], 'PokeTokenBar-Save.json', { type: 'application/json' });

test('signed out, the card asks for a unique trainer name, a password and the save, with the export steps', () => {
  const { card, fileInput, drop, problem } = mountImport();
  expect(card.querySelector('h2')?.textContent).toBe('Trae tu equipo');
  const name = card.querySelector<HTMLInputElement>('#tname')!;
  expect([name.maxLength, name.placeholder, name.value, name.autocomplete]).toEqual([24, 'Ej: Seba', '', 'nickname']);
  expect(card.querySelector('.field small.muted')?.textContent).toBe('Es único: con él y tu contraseña entras desde otro dispositivo.');
  const password = card.querySelector<HTMLInputElement>('#tpass')!;
  expect([password.type, password.autocomplete, password.minLength, password.placeholder]).toEqual(['password', 'new-password', 8, 'Al menos 8 caracteres']);
  expect([drop.getAttribute('role'), drop.getAttribute('tabindex'), drop.textContent]).toEqual(['button', '0', ' Arrastra aquí tu save de PokeTokenBar' + 'o haz clic para elegirlo']);
  expect([fileInput.accept, fileInput.hidden]).toEqual(['.json,application/json', true]);
  expect(problem.hidden).toBe(true);
  expect([...card.querySelectorAll('ol.steps > li code')].map((code) => code.textContent)).toEqual(['PokeTokenBar-Save-….json', '~/Library/Application Support/PokeTokenBar/companion-state.json']);
});

test('a save chosen before the name or with a short password is refused with the reason, and focus goes to the field', async () => {
  const fetch = answering(200, {});
  const { card, problem, fill, choose } = mountImport();
  choose(saveFile());
  flush();
  expect([problem.hidden, problem.textContent]).toEqual([false, 'Primero ponte un nombre de entrenador.']);
  expect(document.activeElement).toBe(card.querySelector('#tname'));
  fill('#tname', 'Ash');
  fill('#tpass', 'short');
  choose(saveFile());
  flush();
  expect(problem.textContent).toBe('La contraseña necesita al menos 8 caracteres.');
  expect(document.activeElement).toBe(card.querySelector('#tpass'));
  fill('#tpass', 'pikachu123');
  choose(new File([new Uint8Array(SAVE_MAX_BYTES + 1)], 'huge.json'));
  flush();
  expect(problem.textContent).toBe('Ese archivo pesa más de 8 MB; no parece un save.');
  expect(fetch).not.toHaveBeenCalled();
});

test('a valid save creates the account, remembers the save on this device, keeps the session and hands over', async () => {
  const fetch = answering(200, { token: KEY, me: ASH });
  const { problem, fill, choose, onDone } = mountImport();
  fill('#tname', '  Ash ');
  fill('#tpass', 'pikachu123');
  choose(saveFile());
  await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  flush();
  expect(fetch.mock.calls[0][0]).toBe('/api/import');
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ name: 'Ash', save: SAVE, password: 'pikachu123' });
  expect((await savestore.storedSave())?.text).toBe(SAVE);
  expect(token()).toBe(KEY);
  expect(me()).toEqual(ASH);
  expect(toastState().message).toBe('¡Listo! 6 Pokémon importados');
  expect(problem.hidden).toBe(true);
});

test('a save the server refuses shows why and lets the player pick again', async () => {
  answering(400, { error: 'Ese archivo no es un save de PokeTokenBar.' });
  const { drop, problem, fill, choose, onDone } = mountImport();
  fill('#tname', 'Ash');
  fill('#tpass', 'pikachu123');
  choose(saveFile('nope'));
  flush();
  expect(drop.querySelector('.muted.small')?.textContent).toBe('Leyendo…');
  await vi.waitFor(() => {
    flush();
    expect(problem.hidden).toBe(false);
  });
  expect(problem.textContent).toBe('Ese archivo no es un save de PokeTokenBar.');
  expect(drop.querySelector('.muted.small')?.textContent).toBe('o haz clic para elegirlo');
  expect(onDone).not.toHaveBeenCalled();
});

test('signed in, the card updates the save under the current name, without a password, and compact drops the title', async () => {
  setMe(ASH);
  const fetch = answering(200, { me: { ...ASH, rosterSize: 9, shinies: 0, totalTokens: 0, team: [], aiLevels: [], roster: [] } });
  const { card, choose, onDone } = mountImport();
  expect(card.querySelector('h2')?.textContent).toBe('Actualizar tu save');
  expect(card.querySelector<HTMLInputElement>('#tname')?.value).toBe('Ash');
  expect(card.querySelector('#tpass')).toBeNull();
  expect(card.querySelector('.field small.muted')).toBeNull();
  choose(saveFile());
  await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  flush();
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ name: 'Ash', save: SAVE });
  expect(toastState().message).toBe('¡Listo! 9 Pokémon importados');
  cleanup();
  expect(mountImport({ compact: true }).card.querySelector('h2')).toBeNull();
});

test('the drop zone opens the file picker on click, Enter or Space, lights up while dragging, and takes a dropped save', async () => {
  answering(200, { token: KEY, me: ASH });
  const { drop, fileInput, fill, onDone } = mountImport();
  const pick = vi.spyOn(fileInput, 'click').mockImplementation(() => undefined);
  fireEvent.click(drop);
  fireEvent.keyDown(drop, { key: 'Enter' });
  fireEvent.keyDown(drop, { key: ' ' });
  fireEvent.keyDown(drop, { key: 'Tab' });
  expect(pick).toHaveBeenCalledTimes(3);
  fireEvent.dragOver(drop);
  flush();
  expect(drop.className).toBe('drop over');
  fireEvent.dragLeave(drop);
  flush();
  expect(drop.className).toBe('drop');
  fill('#tname', 'Ash');
  fill('#tpass', 'pikachu123');
  fireEvent.dragOver(drop);
  fireEvent.drop(drop, { dataTransfer: { files: [saveFile()] } });
  flush();
  expect(drop.className).toBe('drop');
  await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce());
});
