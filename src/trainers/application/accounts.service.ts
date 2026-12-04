import { Injectable } from '@nestjs/common';
import { newId, now } from '../../shared/domain/clock.js';
import { conflict, forbidden, unauthorized } from '../../shared/domain/errors.js';
import { checkPassword, hashPassword, passwordMatches } from '../domain/credentials.js';
import { cleanName, nameKey, Trainer } from '../domain/trainer.js';
import { TrainerRepository } from '../domain/trainer.repository.js';
import { GithubIdentityClient, type GithubGrant } from '../infrastructure/github/github-identity.client.js';
import { basicCredentials, bearerToken } from './auth-headers.js';
import { newToken, sha256 } from './session-tokens.js';

const DECOY_PASSWORD_HASH = hashPassword(newToken());
export const WRONG_CREDENTIALS = 'Nombre o contraseña incorrectos.';

export interface Credentials {
  name: string;
  password: string;
}

@Injectable()
export class AccountsService {
  constructor(
    private readonly trainers: TrainerRepository,
    private readonly github: GithubIdentityClient,
  ) {}

  peekToken(token: string | undefined): Trainer | undefined {
    return token === undefined ? undefined : this.trainers.findByTokenHash(sha256(token));
  }

  authenticate(token: string): Trainer | undefined {
    const trainer = this.peekToken(token);
    if (trainer) {
      trainer.lastSeen = now();
      this.trainers.saveLastSeen(trainer);
    }
    return trainer;
  }

  authenticateHeader(header: string | undefined): Trainer | undefined {
    const token = bearerToken(header);
    return token ? this.authenticate(token) : undefined;
  }

  authenticatePasswordOrSession(header: string | undefined): Trainer | undefined {
    const credentials = basicCredentials(header);
    return credentials ? this.verify(credentials) : this.peekToken(bearerToken(header));
  }

  register(name: string, password: string): { token: string; trainer: Trainer } {
    this.ensureNameFree(name);
    checkPassword(password);
    const token = newToken();
    const trainer = Trainer.register({ id: newId(), name, tokenHash: sha256(token), passwordHash: hashPassword(password), at: now() });
    return { token, trainer };
  }

  verify(credentials: Credentials): Trainer | undefined {
    const key = nameKey(credentials.name);
    const trainer = this.trainers.all().find((candidate) => candidate.hasPassword && nameKey(candidate.name) === key);
    const matches = passwordMatches(credentials.password, trainer?.passwordHash ?? DECOY_PASSWORD_HASH);
    return trainer && matches ? trainer : undefined;
  }

  logIn(credentials: Credentials): { token: string; trainer: Trainer } {
    const trainer = this.verify(credentials);
    if (!trainer) throw unauthorized(WRONG_CREDENTIALS);
    const token = newToken();
    trainer.openSession(sha256(token), now());
    this.trainers.save(trainer);
    return { token, trainer };
  }

  githubClientId(): string {
    return this.github.clientId;
  }

  async logInWithGithub(grant: GithubGrant): Promise<{ token: string; trainer: Trainer }> {
    const identity = await this.github.identify(grant);
    const trainer = this.trainers.findByGithubId(identity.id);
    if (!trainer) throw unauthorized('Ese GitHub no está vinculado a ningún entrenador.');
    const token = newToken();
    trainer.linkGithub(identity);
    trainer.openSession(sha256(token), now());
    this.trainers.save(trainer);
    return { token, trainer };
  }

  async linkGithub(trainer: Trainer, grant: GithubGrant): Promise<Trainer> {
    const identity = await this.github.identify(grant);
    const owner = this.trainers.findByGithubId(identity.id);
    if (owner && owner !== trainer) throw conflict(`Ese GitHub ya está vinculado a ${owner.name}. Desvincúlalo desde su perfil para usarlo acá.`);
    this.changeGithub(trainer, () => trainer.linkGithub(identity));
    return trainer;
  }

  unlinkGithub(trainer: Trainer): Trainer {
    this.changeGithub(trainer, () => trainer.unlinkGithub());
    return trainer;
  }

  private changeGithub(trainer: Trainer, change: () => void): void {
    const previous = trainer.github;
    change();
    try {
      this.trainers.save(trainer);
    } catch (error) {
      trainer.github = previous;
      throw error;
    }
  }

  logOut(trainer: Trainer, token: string): void {
    trainer.closeSession(sha256(token), sha256(newToken()));
    this.trainers.save(trainer);
  }

  setPassword(trainer: Trainer, input: { password: string; currentPassword?: string }): Trainer {
    if (trainer.passwordHash && !passwordMatches(input.currentPassword ?? '', trainer.passwordHash)) throw forbidden('Tu contraseña actual no coincide.');
    if (this.namesake(trainer.name, trainer)) throw conflict(`Otro entrenador también se llama ${trainer.name}: cámbiate el nombre antes de agregar una contraseña, porque con él entras.`);
    checkPassword(input.password);
    trainer.setPassword(hashPassword(input.password));
    this.trainers.save(trainer);
    return trainer;
  }

  ensureNameFree(name: string, owner?: Trainer): void {
    if (this.namesake(name, owner)) throw conflict(`Ya hay un entrenador que se llama ${cleanName(name)}, elige otro nombre.`);
  }

  private namesake(name: string, owner?: Trainer): Trainer | undefined {
    const key = nameKey(name);
    return this.trainers.all().find((other) => other !== owner && nameKey(other.name) === key);
  }
}
