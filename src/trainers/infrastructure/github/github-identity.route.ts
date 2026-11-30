import { z } from 'zod';
import { UPSTREAM_TIMEOUT_MS, type EgressReply, type EgressRoute } from '../../../platform/egress/egress-proxy.js';

export const GITHUB_IDENTIFY_PATH = '/github/identify';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_USER_URL = 'https://api.github.com/user';
const CODE_REJECTED = 'bad_verification_code';

export const GithubUser = z.object({ id: z.number().int().positive(), login: z.string().min(1).max(100) });

export const IdentifyRequest = z.object({
  code: z.string().min(1).max(200),
  codeVerifier: z.string().regex(/^[\w.~-]{43,128}$/),
  redirectUri: z.url(),
});
export type IdentifyRequest = z.infer<typeof IdentifyRequest>;

const TokenReply = z.union([z.object({ access_token: z.string().min(1) }), z.object({ error: z.string() })]);

export interface GithubRouteOptions {
  clientId?: string;
  clientSecret?: string;
  tokenUrl?: string;
  userUrl?: string;
  fetchImpl?: typeof fetch;
  log?: Pick<Console, 'warn'>;
}

const failed = (status: number, error: string): EgressReply => ({ status, body: { error } });

function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(String(body));
  } catch {
    return null;
  }
}

export function githubIdentityRoute({ clientId: rawId, clientSecret: rawSecret, tokenUrl = GITHUB_TOKEN_URL, userUrl = GITHUB_USER_URL, fetchImpl = fetch, log = console }: GithubRouteOptions = {}): EgressRoute {
  const clientId = rawId?.trim();
  const clientSecret = rawSecret?.trim();
  if (!clientId || !clientSecret) throw new Error('Faltan GITHUB_CLIENT_ID y GITHUB_CLIENT_SECRET');
  const upstreamFailed = (what: string, status: number | string): EgressReply => {
    log.warn(`github-proxy: GitHub respondió ${status} en ${what}`);
    return failed(502, 'upstream');
  };
  return {
    path: GITHUB_IDENTIFY_PATH,
    upstream: 'GitHub',
    async forward(body) {
      const request = IdentifyRequest.safeParse(parseJson(body));
      if (!request.success) return failed(400, 'bad request');
      const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
      const exchange = await fetchImpl(tokenUrl, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code: request.data.code, code_verifier: request.data.codeVerifier, redirect_uri: request.data.redirectUri }),
        redirect: 'error',
        signal,
      });
      if (!exchange.ok) return upstreamFailed('el token', exchange.status);
      const token = TokenReply.safeParse(await exchange.json().catch(() => null));
      if (!token.success) return upstreamFailed('el token', 'algo ilegible');
      if ('error' in token.data) return token.data.error === CODE_REJECTED ? failed(401, 'rejected') : upstreamFailed('el token', token.data.error);
      const profile = await fetchImpl(userUrl, {
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token.data.access_token}`, 'User-Agent': 'token-clash', 'X-GitHub-Api-Version': '2022-11-28' },
        redirect: 'error',
        signal,
      });
      if (!profile.ok) return upstreamFailed('el perfil', profile.status);
      const user = GithubUser.safeParse(await profile.json().catch(() => null));
      if (!user.success) return upstreamFailed('el perfil', 'algo ilegible');
      return { status: 200, body: { id: user.data.id, login: user.data.login } };
    },
  };
}
