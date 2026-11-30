import { UPSTREAM_TIMEOUT_MS, type EgressRoute } from '../../../platform/egress/egress-proxy.js';

export const JEV_UPSTREAM = 'https://api.typesafe.ai/v1/systemone';

export interface JevRouteOptions {
  apiKey?: string;
  upstream?: string;
  fetchImpl?: typeof fetch;
  log?: Pick<Console, 'warn'>;
}

export function jevRoute({ apiKey: rawKey, upstream = JEV_UPSTREAM, fetchImpl = fetch, log = console }: JevRouteOptions = {}): EgressRoute {
  const apiKey = rawKey?.trim();
  if (!apiKey) throw new Error('Falta JEV_API_KEY');
  return {
    path: '/v1/systemone',
    upstream: 'TypeSafe',
    async forward(body) {
      const up = await fetchImpl(upstream, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      const text = await up.text();
      if (!up.ok) log.warn(`jev-proxy: TypeSafe respondió ${up.status}`);
      return { status: up.status, body: text };
    },
  };
}
