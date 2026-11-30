import { Injectable } from '@nestjs/common';
import { AppConfig } from '../../../platform/config/app-config.js';
import { invalid, notFound, unavailable } from '../../../shared/domain/errors.js';
import type { GithubIdentity } from '../../domain/trainer.js';
import { GithubUser, type IdentifyRequest } from './github-identity.route.js';

export const GITHUB_CALLBACK_PATH = '/auth/github/callback';
const IDENTIFY_TIMEOUT_MS = 10_000;
const GITHUB_DOWN = 'GitHub no respondió. Prueba de nuevo en un rato.';

export interface GithubGrant {
  code: string;
  codeVerifier: string;
  origin: string;
}

@Injectable()
export class GithubIdentityClient {
  constructor(private readonly config: AppConfig) {}

  get clientId(): string {
    return this.settings().clientId;
  }

  async identify({ code, codeVerifier, origin }: GithubGrant): Promise<GithubIdentity> {
    const { identityUrl } = this.settings();
    const request: IdentifyRequest = { code, codeVerifier, redirectUri: `${this.config.publicOrigin || origin}${GITHUB_CALLBACK_PATH}` };
    let res: Response;
    try {
      res = await fetch(identityUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
        redirect: 'error',
        signal: AbortSignal.timeout(IDENTIFY_TIMEOUT_MS),
      });
    } catch {
      throw unavailable(GITHUB_DOWN);
    }
    if (res.status === 401) throw invalid('GitHub no confirmó tu cuenta. Vuelve a intentarlo.');
    const identity = GithubUser.safeParse(res.ok ? await res.json().catch(() => null) : null);
    if (!identity.success) throw unavailable(GITHUB_DOWN);
    return identity.data;
  }

  private settings() {
    if (!this.config.github) throw notFound('Este servidor no tiene inicio de sesión con GitHub.');
    return this.config.github;
  }
}
