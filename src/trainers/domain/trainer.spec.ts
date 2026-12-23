import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SESSIONS, nameKey, Trainer, type TrainerState } from './trainer.js';
import { STARTER_SPRITES, TRAINER_SPRITES } from '../../catalog/domain/trainer-sprites.js';
import { speciesInForm } from '../../catalog/domain/creatures.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { defaultMoveset } from '../../combat/domain/fighter.js';
import { shopItem } from '../../catalog/domain/shop.js';
import { DomainError } from '../../shared/domain/errors.js';

const fresh = (id = 't1') => Trainer.register({ id, name: 'Ana', tokenHash: 'h', passwordHash: 'p', at: 0 });

test('a trainer looks like one of the trainer sprites until they pick one, always the same', () => {
  const ana = fresh();
  assert.ok(TRAINER_SPRITES.includes(ana.look));
  assert.equal(fresh().look, ana.look);
  ana.chooseAvatar('cynthia');
  assert.equal(ana.look, 'cynthia');
});

test('only a trainer sprite can be picked', () => {
  const ana = fresh();
  for (const key of ['trainer_m_back', 'nadie', '../x']) assert.throws(() => ana.chooseAvatar(key), /no existe/);
  assert.equal(ana.avatar, undefined);
});

const withTokens = (total: number, baseline = 0) => Trainer.restore({ id: 't9', name: 'Ana', tokenHash: 'h', roster: [], team: [], wins: 0, losses: 0, totalTokens: total, createdAt: 0, shopBaseline: baseline });

test('the shop balance is what the save gained since the shop opened, minus what was spent', () => {
  const ana = withTokens(500_000_000, 300_000_000);
  assert.equal(ana.balance, 200_000_000);
  ana.buy('ball:gb');
  assert.equal(ana.balance, 100_000_000);
  assert.ok(ana.owns('ball:gb'));
  assert.throws(() => ana.buy('ball:gb'), /Ya lo tienes/);
  assert.throws(() => ana.buy('ball:mb'), /No te alcanzan/);
  assert.throws(() => ana.buy('ball:xx'), /no existe/);
});

test('the balance is every token the save has used, and a reset save keeps what was already there', () => {
  const fresh = Trainer.register({ id: 'n1', name: 'Nuevo', tokenHash: 'h', passwordHash: 'p', at: 0 });
  fresh.importSave({ roster: [], totalTokens: 900_000_000 } as any, 1);
  assert.equal(fresh.balance, 900_000_000);
  fresh.buy('ball:gb');
  assert.equal(fresh.balance, 800_000_000);
  fresh.importSave({ roster: [], totalTokens: 50_000_000 } as any, 2);
  assert.equal(fresh.balance, 800_000_000);
  fresh.importSave({ roster: [], totalTokens: 150_000_000 } as any, 3);
  assert.equal(fresh.balance, 900_000_000);
});

test('only bought items can be equipped, and taking one off goes back to the default', () => {
  const ana = withTokens(2_000_000_000);
  assert.equal(ana.ball, 'pb');
  assert.throws(() => ana.equip('ball', 'ub'), /cómpralo/);
  ana.buy('ball:ub');
  ana.equip('ball', 'ub');
  assert.equal(ana.ball, 'ub');
  ana.buy('frame:gold');
  ana.equip('frame', 'gold');
  ana.equip('ball', null);
  assert.equal(ana.ball, 'pb');
  assert.deepEqual(ana.equipped, { frame: 'gold' });
});

test('a recolor on sale must be bought to be picked; one worn without buying it is swapped for a default one', () => {
  const ana = withTokens(6_000_000_000);
  assert.throws(() => ana.chooseAvatar('leon_shadow'), /se compra en tu perfil/);
  ana.buy('trainer:leon_shadow');
  ana.chooseAvatar('leon_shadow');
  assert.equal(ana.releaseShopLook(), false);
  const old = Trainer.restore({ id: 'o1', name: 'Beto', tokenHash: 'h', roster: [], team: [], wins: 0, losses: 0, totalTokens: 0, createdAt: 0, avatar: 'leon_shadow' });
  assert.equal(old.releaseShopLook(), true);
  assert.ok(STARTER_SPRITES.includes(old.look));
});

test('a trainer that left the shop gives back what was paid for it, once', () => {
  const beto = Trainer.restore({ id: 'b1', name: 'Beto', tokenHash: 'h', roster: [], team: [], wins: 0, losses: 0, totalTokens: 2_000_000_000, createdAt: 0, shopSpent: 400_000_000, owned: ['trainer:nate', 'ball:gb'] });
  const before = beto.balance;
  assert.equal(beto.refundRetired({ 'trainer:nate': 300_000_000 }), 300_000_000);
  assert.equal(beto.balance, before + 300_000_000);
  assert.deepEqual(beto.owned, ['ball:gb']);
  assert.equal(beto.refundRetired({ 'trainer:nate': 300_000_000 }), 0);
});

test('a Ball that left the shop is refunded and taken off', () => {
  const caro = Trainer.restore({ id: 'c1', name: 'Caro', tokenHash: 'h', roster: [], team: [], wins: 0, losses: 0, totalTokens: 1_000_000_000, createdAt: 0, shopSpent: 100_000_000, owned: ['ball:gv'], equipped: { ball: 'gv' } });
  assert.equal(caro.refundRetired({ 'ball:gv': 100_000_000 }), 100_000_000);
  assert.equal(caro.ball, 'pb');
  assert.deepEqual(caro.owned, []);
});

test('a free Ball is owned by everyone and can be equipped without buying it', () => {
  const ana = Trainer.register({ id: 'f1', name: 'Ana', tokenHash: 'h', passwordHash: 'p', at: 0 });
  for (const key of ['mt', 'sk', 'oc', 'li', 'ma']) assert.ok(ana.owns(`ball:${key}`), key);
  assert.ok(!ana.owns('ball:gb'), 'a common one still has to be bought');
  ana.equip('ball', 'oc');
  assert.equal(ana.ball, 'oc');
});

test('buying a Ball unlocks its recolors, which cannot be bought on their own', () => {
  const ana = withTokens(2_000_000_000);
  assert.throws(() => ana.equip('ball', 'gb-hisui'), /cómpralo/);
  assert.throws(() => ana.buy('ball:gb-hisui'), /viene con su Ball original/);
  ana.buy('ball:gb');
  ana.equip('ball', 'gb-hisui');
  assert.equal(ana.ball, 'gb-hisui');
  assert.deepEqual(ana.owned, ['ball:gb']);
  assert.throws(() => ana.buy('ball:gb-safari'), /Ya lo tienes/);
});

test('the recolors of a free Ball and of the Poké Ball are owned by everyone', () => {
  const ana = fresh();
  for (const key of ['mt-matcha', 'pb-bonguri-azul', 'pb-bonguri-verde']) assert.ok(ana.owns(`ball:${key}`), key);
});

test('a recolor worn when its Ball leaves the shop is taken off with it', () => {
  const caro = Trainer.restore({ id: 'c2', name: 'Caro', tokenHash: 'h', roster: [], team: [], wins: 0, losses: 0, totalTokens: 1_000_000_000, createdAt: 0, shopSpent: 100_000_000, owned: ['ball:gb'], equipped: { ball: 'gb-hisui' } });
  caro.refundRetired({ 'ball:gb': 100_000_000 });
  assert.equal(caro.ball, 'pb');
});

test('each device logged in with the password gets its own session, up to a limit', () => {
  const ana = fresh();
  ana.openSession('phone', 1);
  ana.openSession('laptop', 2);
  assert.deepEqual(ana.sessionHashes, ['h', 'phone', 'laptop']);
  for (let i = 0; i < MAX_SESSIONS; i++) ana.openSession(`device-${i}`, 3 + i);
  assert.equal(ana.sessions!.length, MAX_SESSIONS);
  assert.ok(!ana.sessionHashes.includes('phone'), 'the oldest login is the one that expires');
  assert.ok(ana.sessionHashes.includes('h'), 'the device that created the account keeps its session');
});

test('logging out closes only that device, and the first device can log out too', () => {
  const ana = fresh();
  ana.openSession('phone', 1);
  ana.closeSession('phone', 'unused');
  assert.deepEqual(ana.sessionHashes, ['h']);
  ana.closeSession('h', 'replacement');
  assert.deepEqual(ana.sessionHashes, ['replacement']);
});

test('an account without a password cannot log out: it could never come back', () => {
  const old = Trainer.restore({ id: 'o2', name: 'Beto', tokenHash: 'h', roster: [], team: [], wins: 0, losses: 0, totalTokens: 0, createdAt: 0 });
  assert.equal(old.hasPassword, false);
  assert.throws(() => old.closeSession('h', 'replacement'), /contraseña/);
  old.setPassword('hash');
  assert.equal(old.hasPassword, true);
});

test('a linked GitHub is a way back in: an account without a password can log out once it has one', () => {
  const beto = Trainer.restore({ id: 'o3', name: 'Beto', tokenHash: 'h', roster: [], team: [], wins: 0, losses: 0, totalTokens: 0, createdAt: 0 });
  assert.equal(beto.canSignInElsewhere, false);
  assert.throws(() => beto.closeSession('h', 'replacement'), /GitHub/);
  beto.linkGithub({ id: 42, login: 'beto' });
  assert.equal(beto.canSignInElsewhere, true);
  beto.closeSession('h', 'replacement');
  assert.deepEqual(beto.sessionHashes, ['replacement']);
});

test('linking GitHub keeps its numeric id and current login, and unlinking forgets both', () => {
  const ana = fresh();
  ana.linkGithub({ id: 7, login: 'ana' });
  ana.linkGithub({ id: 7, login: 'ana-renamed' });
  assert.deepEqual(ana.github, { id: 7, login: 'ana-renamed' });
  ana.unlinkGithub();
  assert.equal(ana.github, undefined);
  assert.equal(ana.canSignInElsewhere, true, 'the password still works');
});

test('a trainer with GitHub linked must unlink it before linking a different account', () => {
  const ana = fresh();
  ana.linkGithub({ id: 7, login: 'ana' });
  assert.throws(() => ana.linkGithub({ id: 8, login: 'otra' }), /Ya tienes vinculado GitHub @ana/);
  assert.deepEqual(ana.github, { id: 7, login: 'ana' });
  ana.unlinkGithub();
  ana.linkGithub({ id: 8, login: 'otra' });
  assert.deepEqual(ana.github, { id: 8, login: 'otra' });
});

test('two names are the same name when they differ only in case or spacing', () => {
  assert.equal(nameKey('  Ana   Ketchum '), nameKey('ana ketchum'));
  assert.equal(nameKey('ÁNGEL'), nameKey('ángel'));
  assert.notEqual(nameKey('Ángel'), nameKey('Angel'), 'an accent makes another name');
  assert.equal(nameKey('Ana\u200f'), nameKey('Ana'), 'invisible characters do not make another name');
});

test('a renamed or merged trainer keeps whoever had it: the owned key and the worn one move to the new name', () => {
  const ana = Trainer.restore({ id: 'a1', name: 'Ana', tokenHash: 'h', roster: [], team: [], wins: 0, losses: 0, totalTokens: 0, createdAt: 0, avatar: 'snow_worker_f', owned: ['trainer:aether_grunt_f__lime', 'trainer:aether_grunt_f__peach', 'ball:gb'] });
  assert.equal(ana.renameTrainers({ snow_worker_f: 'worker_f', aether_grunt_f__lime: 'aether_grunt_f__peach' }), true);
  assert.equal(ana.look, 'worker_f');
  assert.deepEqual(ana.owned, ['trainer:aether_grunt_f__peach', 'ball:gb']);
  assert.equal(ana.renameTrainers({ snow_worker_f: 'worker_f' }), false);
});

const withMon = () => Trainer.restore({ id: 't8', name: 'Ana', tokenHash: 'h', roster: [{ id: 'm1', finalID: 25, baseID: 25, rarity: 'rare', shiny: false, level: 50, ivs: { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 }, nature: 'hardy' }], team: ['m1'], wins: 0, losses: 0, totalTokens: 0, createdAt: 0 });

test('a nature can be chosen for a Pokémon, and the one from the save is kept underneath', () => {
  const trainer = withMon();
  trainer.chooseNature('m1', 'timid');
  assert.equal(trainer.entry('m1').natureChoice, 'timid');
  assert.equal(trainer.entry('m1').nature, 'hardy');
  assert.throws(() => trainer.chooseNature('m1', 'brave-ish'), /no existe/);
});

test('EVs can be spread up to 252 per stat and 510 in all', () => {
  const trainer = withMon();
  trainer.chooseEvs('m1', { hp: 6, atk: 252, def: 0, satk: 0, sdef: 0, spd: 252 });
  assert.equal(trainer.entry('m1').evs?.atk, 252);
  assert.throws(() => trainer.chooseEvs('m1', { hp: 0, atk: 253, def: 0, satk: 0, sdef: 0, spd: 0 }), /252/);
  assert.throws(() => trainer.chooseEvs('m1', { hp: 252, atk: 252, def: 8, satk: 0, sdef: 0, spd: 0 }), /510/);
});

const zigzagoonLine = (finalID: number, stage: number) => ({ id: 'aaaaaaaa-0000-0000-0000-000000000009', finalID, baseID: 263, rarity: 'common', shiny: false, level: 100, ivs: { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 }, stage, chainLen: stage + 1 }) as any;

test('updating the save keeps the moves and ability chosen for a Pokémon only while its species can use them', () => {
  const ana = Trainer.restore({ id: 't11', name: 'Ana', tokenHash: 'h', roster: [{ ...zigzagoonLine(862, 2), moveset: ['obstruct'], abilityChoice: 'reckless' }], team: [], wins: 0, losses: 0, totalTokens: 0, createdAt: 0 });
  ana.importSave({ roster: [zigzagoonLine(264, 1)], duplicates: [], totalTokens: 0 } as any, 1);
  assert.equal(ana.roster[0].moveset, undefined);
  assert.equal(ana.roster[0].abilityChoice, undefined);
  const kept = Trainer.restore({ id: 't12', name: 'Ana', tokenHash: 'h', roster: [{ ...zigzagoonLine(264, 1), moveset: ['tackle'], abilityChoice: 'quick-feet' }], team: [], wins: 0, losses: 0, totalTokens: 0, createdAt: 0 });
  kept.importSave({ roster: [zigzagoonLine(264, 1)], duplicates: [], totalTokens: 0 } as any, 1);
  assert.deepEqual(kept.roster[0].moveset, ['tackle']);
  assert.equal(kept.roster[0].abilityChoice, 'quick-feet');
});

test('restore keeps every field of the state, the optional ones included', () => {
  const state: Required<TrainerState> = {
    id: 't1',
    name: 'Ana',
    tokenHash: 'h',
    passwordHash: 'p',
    github: {} as Required<TrainerState>['github'],
    sessions: [],
    roster: [],
    team: [],
    preferred: [],
    wins: 1,
    losses: 2,
    totalTokens: 3,
    createdAt: 4,
    updatedAt: 5,
    lastSeen: 6,
    avatar: 'cynthia',
    shopBaseline: 7,
    shopSpent: 8,
    owned: [],
    equipped: {} as Required<TrainerState>['equipped'],
    duplicates: [],
    recycled: [],
  };
  assert.deepEqual({ ...Trainer.restore(state) }, state);
});

const ivs = { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 };
const mon = (id: string, finalID: number, fields: Partial<RosterEntry> = {}): RosterEntry => ({ id, finalID, baseID: finalID, rarity: 'common', shiny: false, level: 50, ivs, ...fields });
const holding = (roster: RosterEntry[], team: string[] = [], fields: Partial<TrainerState> = {}) =>
  Trainer.restore({ id: 't20', name: 'Ana', tokenHash: 'h', passwordHash: 'p', roster, team, wins: 0, losses: 0, totalTokens: 0, createdAt: 0, ...fields });

test('the default team puts the highest level first, then the rarest, then the shiny one', () => {
  const roster = [
    mon('plain', 18),
    mon('uncommon', 20, { rarity: 'uncommon' }),
    mon('shiny', 12, { shiny: true }),
    mon('legendary', 144, { rarity: 'legendary', level: 40 }),
    mon('rare', 26, { rarity: 'rare' }),
    mon('strongest', 3, { level: 60 }),
    mon('weakest', 9, { level: 5 }),
  ];
  assert.deepEqual(holding(roster).teamEntries().map((entry) => entry.id), ['strongest', 'rare', 'uncommon', 'shiny', 'plain', 'legendary'], 'only six fit');
});

test('without a team of their own a trainer fights with the default team, and a team keeps one Pokémon per species', () => {
  const roster = [mon('weak', 25, { level: 10 }), mon('strong', 25, { level: 90 }), mon('other', 1, { level: 20 })];
  assert.deepEqual(holding(roster).teamEntries().map((entry) => entry.id), ['strong', 'other']);
  assert.deepEqual(holding(roster, ['gone']).teamEntries().map((entry) => entry.id), ['strong', 'other'], 'a team of released Pokémon falls back to the default one');
  assert.deepEqual(holding(roster, ['weak', 'gone', 'strong', 'other']).teamEntries().map((entry) => entry.id), ['weak', 'other']);
});

test('a team snapshot is a copy: changing it leaves the roster as it was', () => {
  const trainer = holding([mon('m1', 25, { nickname: 'Pika' })], ['m1']);
  const [copy] = trainer.teamSnapshot();
  assert.deepEqual(copy, trainer.roster[0]);
  copy.nickname = 'Otro';
  assert.equal(trainer.roster[0].nickname, 'Pika');
});

test('choosing a team keeps the order given, once per Pokémon and species, up to six, and an empty pick keeps the old team', () => {
  const roster = [1, 4, 7, 10, 13, 16, 19].map((finalID) => mon(`m${finalID}`, finalID)).concat(mon('m1-again', 1, { shiny: true }));
  const trainer = holding(roster, ['m1']);
  trainer.chooseTeam(['m4', 'm4', 'nobody', 'm1-again', 'm1']);
  assert.deepEqual(trainer.team, ['m4', 'm1-again']);
  trainer.chooseTeam(['m19', 'm16', 'm13', 'm10', 'm7', 'm4', 'm1']);
  assert.deepEqual(trainer.team, ['m19', 'm16', 'm13', 'm10', 'm7', 'm4']);
  trainer.chooseTeam(['nobody']);
  assert.deepEqual(trainer.team, ['m19', 'm16', 'm13', 'm10', 'm7', 'm4']);
});

test('a nickname is cleaned and cut to 16 characters, a blank one removes it, and an unknown Pokémon is ignored', () => {
  const trainer = holding([mon('m1', 25), mon('m2', 1)]);
  trainer.setNickname('m2', '  Bulbasaurio el grande  ');
  assert.equal(trainer.entry('m2').nickname, 'Bulbasaurio el g');
  assert.equal(trainer.entry('m1').nickname, undefined);
  trainer.setNickname('m2', '   ');
  assert.ok(!('nickname' in trainer.entry('m2')));
  assert.doesNotThrow(() => trainer.setNickname('nobody', 'Nadie'));
});

test('a trainer is renamed with the name cleaned, and a blank name keeps the old one', () => {
  const trainer = holding([]);
  trainer.rename('  Misty‏ ');
  assert.equal(trainer.name, 'Misty');
  trainer.rename('  ');
  assert.equal(trainer.name, 'Misty');
});

test('a Pokémon that is not in the collection cannot be looked up', () => {
  assert.throws(() => holding([mon('m1', 25)]).entry('nobody'), /Ese Pokémon no está en tu colección/);
});

test('a moveset is between one and four distinct moves the Pokémon knows, and it is stored as a copy', () => {
  const trainer = holding([mon('m1', 25)]);
  const moves = defaultMoveset(trainer.entry('m1')).slice(0, 2);
  trainer.chooseMoves('m1', moves);
  assert.deepEqual(trainer.entry('m1').moveset, moves);
  moves.push('splash');
  assert.equal(trainer.entry('m1').moveset?.length, 2);
  assert.throws(() => trainer.chooseMoves('m1', ['hyper-beam']), /Elige entre 1 y 4 movimientos distintos/);
  assert.throws(() => trainer.chooseMoves('m1', []), /Elige entre 1 y 4/);
});

test('an ability must be one of its species and have an effect in Token Clash', () => {
  const trainer = holding([mon('m1', 19)]);
  trainer.chooseAbility('m1', 'guts');
  assert.equal(trainer.entry('m1').abilityChoice, 'guts');
  assert.throws(() => trainer.chooseAbility('m1', 'levitate'), /Esa habilidad no es de su especie/);
  assert.throws(() => trainer.chooseAbility('m1', 'run-away'), /Esa habilidad no tiene efecto en Token Clash/);
  assert.equal(trainer.entry('m1').abilityChoice, 'guts');
});

test('a trainer counts shinies, wins and losses, and remembers when it last changed', () => {
  const trainer = holding([mon('m1', 25, { shiny: true }), mon('m2', 1), mon('m3', 4, { shiny: true })]);
  assert.equal(trainer.shinies, 2);
  trainer.recordWin();
  trainer.recordWin();
  trainer.recordLoss();
  assert.deepEqual([trainer.wins, trainer.losses], [2, 1]);
  trainer.touch(42);
  assert.equal(trainer.updatedAt, 42);
});

test('a look given by the server replaces the one worn, and none goes back to the default look', () => {
  const trainer = holding([], [], { avatar: 'cynthia' });
  trainer.replaceLook('leon');
  assert.equal(trainer.avatar, 'leon');
  trainer.replaceLook(null);
  assert.equal(trainer.avatar, undefined);
  assert.ok(STARTER_SPRITES.includes(trainer.look));
});

test('a trainer that never bought, renamed or recycled anything has nothing to refund, move or top up', () => {
  const trainer = holding([]);
  assert.equal(trainer.refundRetired({ 'ball:gv': 100 }), 0);
  assert.equal(trainer.owned, undefined);
  assert.equal(trainer.renameTrainers({ snow_worker_f: 'worker_f' }), false);
  assert.deepEqual(trainer.recyclable, []);
  assert.equal(trainer.topUpRecycled(), 0);
  assert.deepEqual(trainer.recycled, []);
  assert.throws(() => trainer.recycle('m1', 1), /no está entre tus repetidos/);
});

test('an equipped item must exist in the shop', () => {
  assert.throws(() => holding([]).equip('frame', 'nope'), /Ese artículo no existe/);
});

test('logging out of a device that never logged in leaves no sessions behind', () => {
  const trainer = holding([]);
  trainer.closeSession('phone', 'unused');
  assert.deepEqual(trainer.sessions, []);
  assert.deepEqual(trainer.sessionHashes, ['h']);
});

test('a repeated species is dropped from the roster, the team follows it, and an emptied team gets the default one', () => {
  const clean = holding([mon('m1', 25), mon('m2', 1)], ['m1']);
  assert.equal(clean.dropRepeatedSpecies(), false);
  const repeatedOutsideTeam = holding([mon('m1', 25), mon('m2', 1), mon('m3', 1)], ['m1']);
  assert.equal(repeatedOutsideTeam.dropRepeatedSpecies(), true);
  assert.deepEqual(repeatedOutsideTeam.roster.map((entry) => entry.id), ['m1', 'm2']);
  assert.deepEqual(repeatedOutsideTeam.team, ['m1']);
  const releasedInTeam = holding([mon('m1', 25), mon('m2', 1)], ['m1', 'gone']);
  assert.equal(releasedInTeam.dropRepeatedSpecies(), true);
  assert.deepEqual(releasedInTeam.team, ['m1']);
  const onlyReleased = holding([mon('m1', 25, { level: 10 }), mon('m2', 1, { level: 90 })], ['gone']);
  assert.equal(onlyReleased.dropRepeatedSpecies(), true);
  assert.deepEqual(onlyReleased.team, ['m2', 'm1']);
});

test('a new trainer starts with no Pokémon and no team', () => {
  const ana = fresh();
  assert.deepEqual([ana.roster, ana.team, ana.wins, ana.losses, ana.totalTokens], [[], [], 0, 0, 0]);
});

test('two names that differ inside are different names, even when they shout the same', () => {
  assert.notEqual(nameKey('Ana María'), nameKey('AnaMaría'));
  assert.equal(nameKey('Ana \t María'), nameKey('ana maría'));
  assert.notEqual(nameKey('Strauß'), nameKey('Strauss'));
});

test('logging out of one device leaves the other devices logged in', () => {
  const ana = fresh();
  ana.openSession('phone', 1);
  ana.openSession('laptop', 2);
  ana.closeSession('phone', 'unused');
  assert.deepEqual(ana.sessionHashes, ['h', 'laptop']);
});

test('a shop trainer worn without buying it can be picked again', () => {
  const worn = holding([], [], { avatar: 'leon_shadow' });
  worn.chooseAvatar('leon_shadow');
  assert.equal(worn.look, 'leon_shadow');
});

test('a look outside the shop is never swapped, and a swapped one depends on the trainer', () => {
  const starter = holding([], [], { avatar: 'cynthia' });
  assert.equal(starter.releaseShopLook(), false);
  assert.equal(starter.avatar, 'cynthia');
  const looks = new Set(Array.from({ length: 30 }, (_, i) => {
    const trainer = Trainer.restore({ id: `shop-${i}`, name: 'Beto', tokenHash: 'h', roster: [], team: [], wins: 0, losses: 0, totalTokens: 0, createdAt: 0, avatar: 'leon_shadow' });
    trainer.releaseShopLook();
    return trainer.look;
  }));
  assert.ok(looks.size > 1);
});

test('a refund takes off only what left the shop, and a trainer that owns nothing gets nothing back', () => {
  const caro = Trainer.restore({ id: 'c2', name: 'Caro', tokenHash: 'h', roster: [], team: [], wins: 0, losses: 0, totalTokens: 1_000_000_000, createdAt: 0, shopSpent: 200_000_000, owned: ['ball:gv', 'ball:gb'], equipped: { ball: 'gb' } });
  assert.equal(caro.refundRetired({ 'ball:gv': 100_000_000 }), 100_000_000);
  assert.deepEqual([caro.ball, caro.owned, caro.shopSpent], ['gb', ['ball:gb'], 100_000_000]);
  const empty = holding([]);
  assert.equal(empty.refundRetired({ 'ball:gv': 100_000_000 }), 0);
  assert.deepEqual([empty.owned, empty.shopSpent], [undefined, undefined]);
});

test('a rename that merges, swaps or renames what is owned, or only moves the look, counts as a change', () => {
  const merged = holding([], [], { owned: ['trainer:b', 'trainer:a'] });
  assert.equal(merged.renameTrainers({ a: 'b' }), true);
  assert.deepEqual(merged.owned, ['trainer:b']);
  const swapped = holding([], [], { owned: ['trainer:a', 'trainer:b'] });
  assert.equal(swapped.renameTrainers({ a: 'b', b: 'a' }), true);
  assert.deepEqual(swapped.owned, ['trainer:b', 'trainer:a']);
  const renamed = holding([], [], { owned: ['trainer:a'] });
  assert.equal(renamed.renameTrainers({ a: 'c' }), true);
  assert.deepEqual(renamed.owned, ['trainer:c']);
  const lookOnly = holding([], [], { avatar: 'a' });
  assert.equal(lookOnly.renameTrainers({ a: 'c' }), true);
  assert.deepEqual([lookOnly.avatar, lookOnly.owned], ['c', undefined]);
});

test('a record recycled above the current rate keeps what it got', () => {
  const trainer = holding([], [], { recycled: [{ id: 'a', finalID: 25, rarity: 'common', shiny: false, tokens: 999_000_000, at: 1 }] });
  assert.equal(trainer.topUpRecycled(), 0);
  assert.equal(trainer.recycled![0].tokens, 999_000_000);
});

test('recycling the same repeat twice says it already went through the shredder', () => {
  const trainer = holding([], [], { duplicates: [{ id: 'a', finalID: 25, rarity: 'common', shiny: false, level: 50 }] });
  trainer.recycle('a', 1);
  assert.throws(() => trainer.recycle('a', 2), (error: unknown) => error instanceof DomainError && error.kind === 'conflict' && error.message === 'Ese Pokémon ya pasó por la trituradora.');
});

test('an item that costs the whole balance can be bought, and the first purchase is all that is owned', () => {
  const price = shopItem('ball:gb')!.price;
  const exact = withTokens(price);
  exact.buy('ball:gb');
  assert.deepEqual([exact.owned, exact.balance], [['ball:gb'], 0]);
});

test('a first import picks the default team, and a later one keeps the team chosen', () => {
  const trainer = fresh();
  trainer.importSave({ roster: [mon('m1', 25, { level: 10 }), mon('m2', 1, { level: 90 })], duplicates: [], totalTokens: 0 }, 1);
  assert.deepEqual(trainer.team, ['m2', 'm1']);
  trainer.chooseTeam(['m1']);
  trainer.importSave({ roster: [mon('m1', 25, { level: 10 }), mon('m2', 1, { level: 90 })], duplicates: [], totalTokens: 0 }, 2);
  assert.deepEqual(trainer.team, ['m1']);
});

test('importing a save with the same tokens leaves the shop baseline untouched', () => {
  const unset = holding([], [], { totalTokens: 500 });
  unset.importSave({ roster: [], duplicates: [], totalTokens: 500 }, 1);
  assert.equal(unset.shopBaseline, undefined);
});

test('updating the save keeps no empty choices for a Pokémon that never had one', () => {
  const trainer = holding([mon('m1', 25)], ['m1']);
  trainer.importSave({ roster: [mon('m1', 25, { level: 60 })], duplicates: [], totalTokens: 0 }, 1);
  assert.deepEqual(trainer.roster, [mon('m1', 25, { level: 60 })]);
});

const ARCEUS_FIRE = speciesInForm(493, 'fire');
const lookalikes = () => [mon('plain', 493), mon('fire', ARCEUS_FIRE), mon('shiny-fire', ARCEUS_FIRE, { shiny: true }), mon('bulba', 3)];

test('the preferred variant of a species is remembered, one per species, and takes its place in the team', () => {
  const trainer = holding(lookalikes(), ['bulba', 'plain']);
  assert.equal(trainer.speciesCount, 2);
  trainer.prefer('fire');
  assert.deepEqual([trainer.preferred, trainer.team], [['fire'], ['bulba', 'fire']]);
  trainer.prefer('bulba');
  trainer.prefer('shiny-fire');
  assert.deepEqual([trainer.preferred, trainer.team], [['shiny-fire', 'bulba'], ['bulba', 'shiny-fire']]);
  assert.throws(() => trainer.prefer('gone'), /no está en tu colección/);
});

test('preferring a variant outside the team leaves the team as it was', () => {
  const trainer = holding(lookalikes(), ['bulba']);
  trainer.prefer('fire');
  assert.deepEqual(trainer.team, ['bulba']);
});

test('a type changer swaps its disc for any form not already owned, and that form becomes the preferred one', () => {
  const trainer = holding(lookalikes(), ['bulba', 'plain']);
  const water = speciesInForm(493, 'water');
  assert.equal(trainer.formsFor(trainer.entry('plain')).includes(ARCEUS_FIRE), false, 'fire is already unlocked');
  assert.equal(trainer.formsFor(trainer.entry('plain')).length, 16);
  assert.deepEqual(trainer.formsFor(trainer.entry('bulba')), []);
  trainer.swapForm('fire', water);
  assert.deepEqual([trainer.entry('fire').finalID, trainer.preferred, trainer.team], [water, ['fire'], ['bulba', 'fire']]);
  assert.equal(trainer.formsFor(trainer.entry('plain')).includes(ARCEUS_FIRE), true, 'fire is free again');
  assert.throws(() => trainer.swapForm('plain', water), /ya la tienes/);
  assert.throws(() => trainer.swapForm('bulba', 2), /no puede cambiar/);
});

test('the chosen disc survives a new save, unless the save brings that very variant', () => {
  const water = speciesInForm(493, 'water');
  const trainer = holding([mon('plain', 493)], ['plain']);
  trainer.swapForm('plain', water);
  trainer.importSave({ roster: [mon('plain', 493)], duplicates: [], totalTokens: 0 }, 1);
  assert.equal(trainer.entry('plain').finalID, water);
  trainer.importSave({ roster: [mon('plain', 493), mon('hatched', water)], duplicates: [], totalTokens: 0 }, 2);
  assert.deepEqual([trainer.entry('plain').finalID, trainer.entry('plain').formChoice, trainer.entry('hatched').finalID], [493, undefined, water]);
});

test('swapping the form drops the moves the new form cannot learn', () => {
  const heat = speciesInForm(479, 'heat');
  const trainer = holding([mon('rotom', heat, { moveset: ['overheat'] })], ['rotom']);
  trainer.swapForm('rotom', speciesInForm(479, 'wash'));
  assert.equal(trainer.entry('rotom').moveset, undefined);
});

test('a team never carries two variants of a species', () => {
  const trainer = holding(lookalikes(), ['bulba']);
  trainer.chooseTeam(['plain', 'fire', 'bulba']);
  assert.deepEqual(trainer.team, ['plain', 'bulba']);
});

test('updating the save keeps the preferred variant, or its replacement of the same look', () => {
  const trainer = holding(lookalikes(), ['bulba']);
  trainer.prefer('fire');
  trainer.importSave({ roster: [mon('plain', 493), mon('new-fire', ARCEUS_FIRE), mon('bulba', 3)], duplicates: [], totalTokens: 0 }, 1);
  assert.deepEqual(trainer.preferred, ['new-fire']);
  trainer.importSave({ roster: [mon('plain', 493), mon('bulba', 3)], duplicates: [], totalTokens: 0 }, 2);
  assert.deepEqual(trainer.preferred, []);
});

test('the collection leaves out what still evolves, also from the team, and keeps it stored', () => {
  const trainer = holding([mon('charmeleon', 5), mon('blastoise', 9), mon('scyther', 123), mon('ivysaur', 2, { shiny: true })], ['charmeleon', 'scyther']);
  assert.deepEqual(trainer.collection.map((entry) => entry.id), ['blastoise', 'scyther']);
  assert.deepEqual(trainer.teamEntries().map((entry) => entry.id), ['scyther']);
  assert.deepEqual([trainer.speciesCount, trainer.shinies, trainer.roster.length], [2, 0, 4]);
  trainer.chooseTeam(['ivysaur', 'blastoise']);
  assert.deepEqual(trainer.team, ['blastoise']);
});

test('a trainer whose only Pokémon still evolves plays with it', () => {
  const trainer = holding([mon('charmeleon', 5)], ['charmeleon']);
  assert.deepEqual(trainer.teamEntries().map((entry) => entry.id), ['charmeleon']);
});

test('a regional form counts as its own species: it goes in the team next to the regular one and has its own preferred variant', () => {
  const alolan = speciesInForm(26, 'alola');
  const trainer = holding([mon('raichu', 26), mon('alolan', alolan), mon('shiny-alolan', alolan, { shiny: true })], ['raichu', 'alolan']);
  assert.equal(trainer.speciesCount, 2);
  trainer.prefer('raichu');
  trainer.prefer('shiny-alolan');
  assert.deepEqual([trainer.preferred, trainer.team], [['shiny-alolan', 'raichu'], ['raichu', 'shiny-alolan']]);
});

test('the shiny of a costumed Pikachu, which has no animation, stays out of the collection while the regular one is in', () => {
  const costumed = speciesInForm(25, 'rock-star');
  const trainer = holding([mon('plain', costumed), mon('shiny', costumed, { shiny: true })], ['shiny']);
  assert.deepEqual(trainer.collection.map((entry) => entry.id), ['plain']);
  assert.deepEqual(trainer.teamEntries().map((entry) => entry.id), ['plain']);
});

const imported = (roster: RosterEntry[]) => ({ roster, duplicates: [], totalTokens: 0 });

test('a shiny that arrives takes the place of the same form, also in the team', () => {
  const trainer = holding([mon('plain', 26), mon('bulba', 3)], ['bulba', 'plain']);
  trainer.importSave(imported([mon('plain', 26), mon('bulba', 3), mon('shiny', 26, { shiny: true })]), 1);
  assert.deepEqual([trainer.preferred, trainer.team], [['shiny'], ['bulba', 'shiny']]);
});

test('a shiny that arrives leaves another form in use as it was', () => {
  const trainer = holding([mon('plain', 493), mon('fire', ARCEUS_FIRE)], ['fire']);
  trainer.importSave(imported([mon('plain', 493), mon('fire', ARCEUS_FIRE), mon('shiny', 493, { shiny: true })]), 1);
  assert.deepEqual([trainer.preferred, trainer.team], [[], ['fire']]);
});

test('a shiny that was already there never undoes the choice of the regular one', () => {
  const roster = [mon('plain', 26), mon('shiny', 26, { shiny: true })];
  const trainer = holding(roster, ['shiny']);
  trainer.prefer('plain');
  trainer.importSave(imported(roster), 1);
  assert.deepEqual([trainer.preferred, trainer.team], [['plain'], ['plain']]);
});

test('the first save starts with the shiny of each form in use', () => {
  const trainer = holding([]);
  trainer.importSave(imported([mon('plain', 26, { level: 90 }), mon('shiny', 26, { shiny: true })]), 1);
  assert.deepEqual([trainer.preferred, trainer.team], [['shiny'], ['shiny']]);
});

test('every species turns shiny or back at once, keeping its form, and the ones in a single color stay', () => {
  const water = speciesInForm(493, 'water');
  const trainer = holding([...lookalikes(), mon('water', water), mon('raichu', 26), mon('shiny-raichu', 26, { shiny: true })], ['bulba', 'fire']);
  trainer.showAllShiny(true);
  assert.deepEqual([trainer.team, trainer.preferred], [['bulba', 'shiny-fire'], ['shiny-fire', 'shiny-raichu']]);
  trainer.showAllShiny(false);
  assert.deepEqual([trainer.team, trainer.preferred], [['bulba', 'fire'], ['fire', 'raichu']]);
});

test('turning everything shiny keeps the gender in use, and without a choice starts from the first form', () => {
  const trainer = holding([
    mon('male', 26, { gender: 'male' }),
    mon('shiny-female', 26, { gender: 'female', shiny: true }),
    mon('shiny-male', 26, { gender: 'male', shiny: true }),
    mon('fire', ARCEUS_FIRE),
    mon('plain', 493),
    mon('shiny-fire', ARCEUS_FIRE, { shiny: true }),
    mon('shiny-plain', 493, { shiny: true }),
  ], ['male']);
  trainer.showAllShiny(true);
  assert.deepEqual([trainer.team, trainer.preferred], [['shiny-male'], ['shiny-male', 'shiny-plain']]);
});

test('turning everything shiny passes a type changer to the form in use', () => {
  const trainer = holding([mon('fire', ARCEUS_FIRE), mon('shiny', 493, { shiny: true })], ['fire']);
  trainer.showAllShiny(true);
  assert.deepEqual([trainer.team, trainer.entry('shiny').finalID], [['shiny'], ARCEUS_FIRE]);
});

test('the forms the weather or the HP bring out in battle are not variants', () => {
  assert.deepEqual([speciesInForm(351, 'sunny'), speciesInForm(421, 'sunshine'), speciesInForm(555, 'zen')], [351, 421, 555]);
});
