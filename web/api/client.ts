import { untrack } from 'solid-js';
import { createLive } from '../state/live.ts';
import { storage } from '../state/storage.ts';

const TOKEN_KEY = 'tc_token';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const [token, writeToken] = createLive(storage.getItem(TOKEN_KEY));

export { token };

export function setToken(next: string | null): void {
  writeToken(next);
  storage.setItem(TOKEN_KEY, next);
}

export interface ApiRequest {
  method?: string;
  body?: unknown;
}

export async function api<Response = unknown>(path: string, { method = 'GET', body }: ApiRequest = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  if (body) headers['Content-Type'] = 'application/json';
  const bearer = untrack(token);
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Error ${res.status}`, res.status);
  return data;
}

export const wsURL = (): string => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
