import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { forgetSession, me, token } from '../../state/session.ts';
import { toastState } from '../../state/toast.ts';
import { LoginCard } from './LoginCard.tsx';

const ASH = { id: 'u1', name: 'Ash', avatar: 'red', frame: null, wins: 3, losses: 1, hasPassword: true, rosterSize: 6, shinies: 0, totalTokens: 0, team: [], aiLevels: [], roster: [] };
const KEY = 'abcdefghijklmnopqrstuvwxyz012345';

function answering(status: number, body: unknown) {
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  const fetch = vi.fn(async (_path: string, _init?: RequestInit) => {
    await answered;
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal('fetch', fetch);
  return { fetch, answer };
}

beforeEach(() => forgetSession());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mountLogin(onDone = vi.fn()) {
  const view = render(() => <LoginCard onDone={onDone} />);
  const form = view.container.querySelector('form.card')!;
  const user = form.querySelector<HTMLInputElement>('#luser')!;
  const password = form.querySelector<HTMLInputElement>('#lpass')!;
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const problem = form.querySelector<HTMLElement>('p.error')!;
  const logIn = (name: string, secret: string) => {
    fireEvent.input(user, { target: { value: name } });
    fireEvent.input(password, { target: { value: secret } });
    fireEvent.submit(form);
  };
  return { form, user, password, submit, problem, logIn, onDone };
}

test('the login card asks for the trainer name and password with the fields browsers fill in', () => {
  const { form, user, password, submit, problem } = mountLogin();
  expect(form.querySelector('h2')?.textContent).toBe('Entra a tu cuenta');
  expect([...form.querySelectorAll('.field > label')].map((label) => [label.getAttribute('for'), label.textContent])).toEqual([
    ['luser', 'Nombre de entrenador'],
    ['lpass', 'Contraseña'],
  ]);
  expect([user.type, user.maxLength, user.autocomplete, user.required, user.getAttribute('autocapitalize'), user.getAttribute('spellcheck')]).toEqual(['text', 24, 'username', true, 'none', 'false']);
  expect([password.type, password.autocomplete, password.required]).toEqual(['password', 'current-password', true]);
  expect([submit.className, submit.textContent, submit.disabled]).toEqual(['btn primary', 'Entrar', false]);
  expect(problem.hidden).toBe(true);
  expect(form.querySelector('p.muted.small')?.textContent).toBe('Tu nombre de entrenador y la contraseña que elegiste al crear tu cuenta o en tu perfil.');
});

test('logging in keeps the session, greets the trainer and hands over, with the button locked meanwhile', async () => {
  const { fetch, answer } = answering(200, { token: KEY, me: ASH });
  const { submit, logIn, onDone } = mountLogin();
  logIn('Ash', 'pikachu123');
  flush();
  expect(submit.disabled).toBe(true);
  expect(fetch.mock.calls[0][0]).toBe('/api/login');
  expect([fetch.mock.calls[0][1]?.method, JSON.parse(String(fetch.mock.calls[0][1]?.body))]).toEqual(['POST', { name: 'Ash', password: 'pikachu123' }]);
  answer();
  await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  flush();
  expect(token()).toBe(KEY);
  expect(me()).toEqual(ASH);
  expect(toastState().message).toBe('Hola de nuevo, Ash');
});

test('a refused login shows the reason, unlocks the button and selects the password to retype it', async () => {
  const { answer } = answering(401, { error: 'Nombre o contraseña incorrectos.' });
  const { submit, password, problem, logIn, onDone } = mountLogin();
  logIn('Ash', 'wrongpass');
  answer();
  await vi.waitFor(() => {
    flush();
    expect(problem.hidden).toBe(false);
  });
  expect(problem.textContent).toBe('Nombre o contraseña incorrectos.');
  expect(submit.disabled).toBe(false);
  expect([password.selectionStart, password.selectionEnd]).toEqual([0, 'wrongpass'.length]);
  expect(token()).toBeNull();
  expect(onDone).not.toHaveBeenCalled();
});
