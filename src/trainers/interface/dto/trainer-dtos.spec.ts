import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GithubGrantDto, LogInDto, SetPasswordDto } from './credentials.dto.js';
import { ImportSaveDto } from './import-save.dto.js';
import { SyncSaveDto } from './sync-save.dto.js';
import { RecycleDto } from './recycle.dto.js';
import { BuyDto, EquipDto } from './shop.dto.js';
import { UpdateMonDto } from './update-mon.dto.js';
import { UpdateProfileDto } from './update-profile.dto.js';

test('a missing save keeps its own message, written for the player', () => {
  const missing = ImportSaveDto.safeParse({ name: 'Ana' });
  assert.equal(missing.success, false);
  assert.equal(missing.error!.issues[0].message, 'Falta el archivo.');
  assert.deepEqual(ImportSaveDto.parse({ save: '{}' }), { save: '{}' });
});

test('the profile and a Pokémon take only the expected shapes', () => {
  assert.equal(UpdateProfileDto.safeParse({ team: 'abc' }).success, false);
  assert.equal(UpdateProfileDto.safeParse({ nickname: { id: 'x' } }).success, false);
  assert.equal(UpdateProfileDto.parse({ nickname: null }).nickname, null);
  assert.equal(UpdateMonDto.safeParse({ moves: 'tackle' }).success, false);
  assert.deepEqual(UpdateMonDto.parse({ ability: 'static' }), { ability: 'static' });
});

test('a purchase names one item', () => {
  assert.deepEqual(BuyDto.parse({ item: 'ball:gb' }), { item: 'ball:gb' });
  assert.equal(BuyDto.safeParse({}).success, false);
  assert.equal(BuyDto.safeParse({ item: 42 }).success, false);
});

test('equipping takes a known kind and an item key, or null to take it off', () => {
  assert.deepEqual(EquipDto.parse({ kind: 'ball', key: 'gb' }), { kind: 'ball', key: 'gb' });
  assert.deepEqual(EquipDto.parse({ kind: 'frame', key: null }), { kind: 'frame', key: null });
  assert.equal(EquipDto.safeParse({ kind: 'trainer', key: 'red' }).success, false, 'trainers are a look, not equipment');
  assert.equal(EquipDto.safeParse({ kind: 'ball' }).success, false, 'taking an item off is an explicit null');
});

test('recycling names one roster entry, bounded in length', () => {
  assert.deepEqual(RecycleDto.parse({ entry: 'abc' }), { entry: 'abc' });
  assert.equal(RecycleDto.safeParse({ entry: '' }).success, false);
  assert.equal(RecycleDto.safeParse({ entry: 'x'.repeat(101) }).success, false);
});

test('logging in takes the trainer name and a password, and changing it may carry the current one', () => {
  assert.deepEqual(LogInDto.parse({ name: 'Ana', password: 'secreta-1' }), { name: 'Ana', password: 'secreta-1' });
  assert.equal(LogInDto.safeParse({ name: 'Ana' }).error!.issues[0].message, 'Escribe tu contraseña.');
  assert.equal(SetPasswordDto.safeParse({ password: 42 }).success, false);
  assert.deepEqual(SetPasswordDto.parse({ password: 'nueva-123', currentPassword: 'vieja-123' }).currentPassword, 'vieja-123');
  assert.deepEqual(ImportSaveDto.parse({ save: '{}', name: 'Ana', password: 'secreta-1' }), { save: '{}', name: 'Ana', password: 'secreta-1' });
});

test('coming back from GitHub carries its code and the PKCE verifier the browser kept', () => {
  const grant = { code: 'abc123', codeVerifier: 'v'.repeat(43) };
  assert.deepEqual(GithubGrantDto.parse(grant), grant);
  assert.equal(GithubGrantDto.safeParse({ codeVerifier: grant.codeVerifier }).error!.issues[0].message, 'Falta el código que manda GitHub.');
  assert.equal(GithubGrantDto.safeParse({ ...grant, codeVerifier: 'short' }).error!.issues[0].message, 'La prueba del inicio de sesión con GitHub no es válida.');
  assert.equal(GithubGrantDto.safeParse({ ...grant, code: 'x'.repeat(201) }).success, false);
});

test('the automatic upload takes the save file itself as the body', () => {
  assert.deepEqual(SyncSaveDto.parse({ format: 'poketokenbar.save', state: {} }), { format: 'poketokenbar.save', state: {} });
  assert.equal(SyncSaveDto.safeParse([1, 2]).error!.issues[0].message, 'El cuerpo tiene que ser el archivo de PokeTokenBar.');
});

test('UpdateMonDto takes a nature and an EV spread', () => {
  const evs = { hp: 6, atk: 252, def: 0, satk: 0, sdef: 0, spd: 252 };
  assert.deepEqual(UpdateMonDto.parse({ nature: 'timid', evs }), { nature: 'timid', evs });
  assert.throws(() => UpdateMonDto.parse({ nature: 'sleepy' }));
  assert.throws(() => UpdateMonDto.parse({ evs: { ...evs, atk: 300 } }));
});
