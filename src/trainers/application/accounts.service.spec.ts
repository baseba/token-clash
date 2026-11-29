import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppConfig } from '../../platform/config/app-config.js';
import { Trainer, type GithubIdentity } from '../domain/trainer.js';
import { TrainerRepository } from '../domain/trainer.repository.js';
import { GithubIdentityClient } from '../infrastructure/github/github-identity.client.js';
import { AccountsService } from './accounts.service.js';

class BrokenDiskRepository extends TrainerRepository {
  constructor(private readonly trainers: Trainer[]) {
    super();
  }
  all(): Trainer[] {
    return this.trainers;
  }
  findById(id: string): Trainer | undefined {
    return this.trainers.find((trainer) => trainer.id === id);
  }
  findByTokenHash(tokenHash: string): Trainer | undefined {
    return this.trainers.find((trainer) => trainer.sessionHashes.includes(tokenHash));
  }
  findByGithubId(githubId: number): Trainer | undefined {
    return this.trainers.find((trainer) => trainer.github?.id === githubId);
  }
  save(): void {
    throw new Error('disk full');
  }
  saveLastSeen(): void {}
}

class FixedGithub extends GithubIdentityClient {
  constructor(private readonly identity: GithubIdentity) {
    super(AppConfig.fromEnv({}));
  }
  override async identify(): Promise<GithubIdentity> {
    return this.identity;
  }
}

const GRANT = { code: 'the-code', codeVerifier: 'v'.repeat(43), origin: 'https://clash.example.com' };
const trainerWith = (github?: GithubIdentity) => Trainer.restore({ id: 't1', name: 'Ana', tokenHash: 'h', github, roster: [], team: [], wins: 0, losses: 0, totalTokens: 0, createdAt: 0 });

test('a link that fails to save leaves the trainer with the GitHub it had', async () => {
  const ana = trainerWith({ id: 7, login: 'ana' });
  const accounts = new AccountsService(new BrokenDiskRepository([ana]), new FixedGithub({ id: 7, login: 'ana-renamed' }));
  await assert.rejects(accounts.linkGithub(ana, GRANT), /disk full/);
  assert.deepEqual(ana.github, { id: 7, login: 'ana' });
});

test('an unlink that fails to save leaves the GitHub linked', () => {
  const ana = trainerWith({ id: 7, login: 'ana' });
  const accounts = new AccountsService(new BrokenDiskRepository([ana]), new FixedGithub({ id: 7, login: 'ana' }));
  assert.throws(() => accounts.unlinkGithub(ana), /disk full/);
  assert.deepEqual(ana.github, { id: 7, login: 'ana' });
});

test('a first link that fails to save leaves the trainer without GitHub', async () => {
  const ana = trainerWith();
  const accounts = new AccountsService(new BrokenDiskRepository([ana]), new FixedGithub({ id: 8, login: 'ana' }));
  await assert.rejects(accounts.linkGithub(ana, GRANT), /disk full/);
  assert.equal(ana.github, undefined);
});
