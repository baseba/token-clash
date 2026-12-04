import { api, ApiError } from '../api/client.ts';
import { createLive } from '../state/live.ts';
import { me } from './session.ts';
import { tabStorage } from '../state/storage.ts';

export type GithubIntent = 'login' | 'link';

export interface GithubGrant {
  code: string;
  codeVerifier: string;
}

export type GithubReturn = ({ ok: true; intent: GithubIntent; trainerId?: string } & GithubGrant) | { ok: false; intent: GithubIntent; problem: string };

export const GITHUB_CALLBACK_PATH = '/auth/github/callback';
export const POKETOKENBAR_SCHEME = 'tokenclash-poketokenbar';
export const POKETOKENBAR_STATE_PREFIX = 'poketokenbar.';
const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const PENDING_KEY = 'tc_github';
const NOT_YOURS = 'No pudimos comprobar que este inicio de sesión con GitHub lo empezaste tú en este navegador. Vuelve a intentarlo.';

interface Pending {
  state: string;
  verifier: string;
  intent: GithubIntent;
  trainerId?: string;
}

const [githubClientId, setGithubClientId] = createLive<string | null>(null);
let asked = false;

export function githubAvailable(): string | null {
  if (!asked) {
    asked = true;
    api<{ clientId: string }>('/api/auth/github').then(
      ({ clientId }) => setGithubClientId(clientId),
      (failure: unknown) => {
        if (!(failure instanceof ApiError && failure.status === 404)) asked = false;
      },
    );
  }
  return githubClientId();
}

const base64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const randomKey = (): string => base64url(crypto.getRandomValues(new Uint8Array(32)));

async function challengeFor(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

export async function goToGithub(intent: GithubIntent): Promise<void> {
  const clientId = githubClientId();
  if (!clientId) throw new Error('Este servidor no tiene inicio de sesión con GitHub.');
  const pending: Pending = { state: randomKey(), verifier: randomKey(), intent, trainerId: intent === 'link' ? me()?.id : undefined };
  if (!tabStorage.setItem(PENDING_KEY, JSON.stringify(pending))) throw new Error('Tu navegador no deja guardar datos de esta pestaña, así que no podemos entrar con GitHub.');
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: location.origin + GITHUB_CALLBACK_PATH,
    state: pending.state,
    code_challenge: await challengeFor(pending.verifier),
    code_challenge_method: 'S256',
  });
  location.assign(`${GITHUB_AUTHORIZE_URL}?${query}`);
}

export function poketokenbarReturn(search: string): string | null {
  const query = search.replace(/^\?/, '');
  return new URLSearchParams(query).get('state')?.startsWith(POKETOKENBAR_STATE_PREFIX) ? `${POKETOKENBAR_SCHEME}://github?${query}` : null;
}

const isPending = (value: unknown): value is Pending =>
  typeof value === 'object' &&
  value !== null &&
  'state' in value &&
  typeof value.state === 'string' &&
  'verifier' in value &&
  typeof value.verifier === 'string' &&
  'intent' in value &&
  (value.intent === 'login' || value.intent === 'link') &&
  (!('trainerId' in value) || value.trainerId === undefined || typeof value.trainerId === 'string');

function readPending(): Pending | null {
  const raw = tabStorage.getItem(PENDING_KEY);
  tabStorage.setItem(PENDING_KEY, null);
  try {
    const pending: unknown = JSON.parse(raw ?? 'null');
    return isPending(pending) ? pending : null;
  } catch {
    return null;
  }
}

export function takeGithubReturn(search: string): GithubReturn {
  const pending = readPending();
  const params = new URLSearchParams(search);
  const intent = pending?.intent ?? 'login';
  if (params.get('error') === 'access_denied') return { ok: false, intent, problem: 'Cancelaste el inicio de sesión en GitHub.' };
  const code = params.get('code');
  if (!pending || !code || params.get('state') !== pending.state) return { ok: false, intent, problem: NOT_YOURS };
  return { ok: true, intent, code, codeVerifier: pending.verifier, trainerId: pending.trainerId };
}
