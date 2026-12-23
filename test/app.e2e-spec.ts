import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { jevRoute } from '../src/combat/infrastructure/jev/jev-proxy.js';
import { createEgressProxy } from '../src/platform/egress/egress-proxy.js';
import { githubIdentityRoute } from '../src/trainers/infrastructure/github/github-identity.route.js';
import { DOWNLOADED_CONTRIBUTORS } from '../src/trainers/domain/contributors.js';
import { PROJECT_ROOT } from '../src/shared/paths.js';
import { appProcess, FAST_TIMINGS, type AppProcess } from './app-process.js';

const save = readFileSync(join(PROJECT_ROOT, 'test', 'fixtures', 'export.json'), 'utf8');

const FAKE_JEV_KEY = 'fake-jev-key';
const jevCalls: any[] = [];
const fakeJev = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const body = JSON.parse(String(raw));
    jevCalls.push({ auth: req.headers.authorization, body });
    const keys = Object.keys(body.questions.action.criteria);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ model: body.model, answers: { action: { type: 'choice', choice: keys[keys.length - 1], confidence: 0.9, probabilities: {} } }, usage: { input_tokens: 1, output_tokens: 1 } }));
  });
});

const FAKE_GITHUB_CLIENT_ID = 'fake-github-client';
const [CONTRIBUTOR] = DOWNLOADED_CONTRIBUTORS;
const GITHUB_USERS: Record<string, { id: number; login: string }> = { gata: { id: 4242, login: 'gata' }, nadie: { id: 777, login: 'nadie' }, memoria: { id: 9001, login: 'memoria' }, sincronizadora: { id: 5150, login: 'sincronizadora' }, ...(CONTRIBUTOR && { colaboradora: { id: CONTRIBUTOR.id, login: 'colaboradora' } }) };
const githubExchanges: URLSearchParams[] = [];
const fakeGithub = (async (url: string, init: RequestInit) => {
  if (url.endsWith('/access_token')) {
    const form = init.body as URLSearchParams;
    githubExchanges.push(form);
    const code = form.get('code') ?? '';
    return Response.json(code in GITHUB_USERS ? { access_token: `token-${code}` } : { error: 'bad_verification_code' });
  }
  const login = String((init.headers as Record<string, string>).Authorization).replace('Bearer token-', '');
  return Response.json(GITHUB_USERS[login]);
}) as typeof fetch;
const githubGrant = (code: string) => ({ code, codeVerifier: 'pkce-verifier-'.padEnd(43, 'x') });

let jevProxy: Server;
let app: AppProcess;
let base: string;
let PORT: number;

before(async () => {
  await new Promise<void>((r) => fakeJev.listen(0, '127.0.0.1', r));
  jevProxy = createEgressProxy([
    jevRoute({ apiKey: FAKE_JEV_KEY, upstream: `http://127.0.0.1:${(fakeJev.address() as AddressInfo).port}/v1/systemone` }),
    githubIdentityRoute({ clientId: FAKE_GITHUB_CLIENT_ID, clientSecret: 'fake-github-secret', fetchImpl: fakeGithub }),
  ]);
  await new Promise<void>((r) => jevProxy.listen(0, '127.0.0.1', r));
  const proxyPort = (jevProxy.address() as AddressInfo).port;
  app = appProcess({ ...FAST_TIMINGS, SEAT_GRACE_MS: '60000', TRUST_CF_CONNECTING_IP: '1', JEV_API_KEY: '', JEV_API_URL: `http://127.0.0.1:${proxyPort}/v1/systemone`, GITHUB_CLIENT_ID: FAKE_GITHUB_CLIENT_ID, GITHUB_IDENTITY_URL: `http://127.0.0.1:${proxyPort}/github/identify` }, 18000);
  ({ base, port: PORT } = app);
  await app.start();
});
after(() => {
  app.kill();
  jevProxy.close();
  fakeJev.close();
});

const newAccount = () => ({ password: 'contraseña-segura' });

async function call(path: string, { method = 'GET', body = undefined as unknown, token = undefined as string | undefined, ip = undefined as string | undefined, server = app } = {}): Promise<{ status: number; data: any; headers: Headers }> {
  const res = await fetch(server.base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(ip ? { 'CF-Connecting-IP': ip } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null), headers: res.headers };
}

function player(room: string, token: string | null): { ws: WebSocket; frames: any[]; ended: Promise<any> } {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const frames: any[] = [];
  let resolveEnd: (m: any) => void;
  const ended = new Promise<any>((r) => (resolveEnd = r));
  ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', room, token })));
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw));
    frames.push(m);
    if (m.state?.status === 'finished') resolveEnd(m);
    if (m.type === 'lobby' && m.you != null && !m.players[m.you].ready) ws.send(JSON.stringify({ type: 'set-ready', ready: true }));
    const mine = m.preview && m.you != null ? m.preview.sides[m.you] : null;
    if (mine && !mine.ready) ws.send(JSON.stringify({ type: 'pick', picks: mine.party.slice(0, mine.needed).map((_, i) => i) }));
    if (m.actions?.length) ws.send(JSON.stringify({ type: 'act', action: m.actions[0] }));
  });
  return { ws, frames, ended };
}

test('import → challenge → accept → live battle → leaderboard', async () => {
  const a = await call('/api/import', { method: 'POST', body: { name: 'Ana', save, ...newAccount() } });
  assert.equal(a.status, 200);
  assert.ok(a.data.token);
  assert.equal(a.data.me.roster.length, 4);
  assert.equal(a.data.me.team.length, 4);
  const b = await call('/api/import', { method: 'POST', body: { name: 'Beto <b>', save, ...newAccount() } });

  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.match(await home.text(), /<title>Token Clash<\/title>/);
  const help = await fetch(`${base}/ayuda`);
  assert.deepEqual([help.status, help.headers.get('content-type')], [200, 'text/html; charset=utf-8'], 'the help page opens from its own link');

  const page = await fetch(`${base}/b/abcdef`);
  assert.equal(page.status, 200);
  const csp = new Map(page.headers.get('content-security-policy').split(';').map((directive) => directive.trim().split(/\s+/)).map(([name, ...sources]) => [name, sources]));
  assert.deepEqual(csp.get('default-src'), ["'self'"]);
  const upstream = ['https://cdn.jsdelivr.net', 'https://raw.githubusercontent.com'];
  assert.deepEqual(csp.get('img-src'), ["'self'", 'data:', ...upstream], 'sprites and battle animations load from the CDNs');
  assert.deepEqual(csp.get('connect-src'), ["'self'", ...upstream], 'cries, sounds and music are fetched from the CDNs');
  for (const [name, sources] of csp) if (!['img-src', 'connect-src'].includes(name)) assert.ok(!sources.some((source) => source.startsWith('https:')), `${name} stays closed`);

  const versioned = (await (await fetch(`${base}/shared/upstream.js?v=dev`)).text()).match(/\/upstream\/\$\{name\}\.json\?v=(\w+)/);
  assert.ok(versioned && versioned[1] !== 'dev', 'the page asks for the manifests with the deploy version');
  const manifest = await fetch(`${base}/upstream/sprites.json?v=${versioned[1]}`);
  assert.equal(manifest.status, 200);
  assert.equal(manifest.headers.get('cache-control'), 'public, max-age=31536000, immutable', 'a versioned manifest is cached');

  const team = [a.data.me.roster[3].uid];
  assert.deepEqual((await call('/api/me', { method: 'PUT', token: a.data.token, body: { team } })).data.me.team, team);

  const ch = await call('/api/challenges', { method: 'POST', token: a.data.token, body: { visibility: 'private' } });
  assert.equal(ch.status, 200);
  const id = ch.data.challenge.id;
  assert.equal(ch.data.challenge.hostTeam.length, 1);
  assert.equal(ch.data.challenge.hostTeam[0].level, 100);

  const shared = await (await fetch(`${base}/b/${id}`)).text();
  assert.match(shared, /<meta property="og:title" content="Ana te desafía a una batalla">/);
  const ogImage = shared.match(/<meta property="og:image" content="([^"]+)">/)?.[1];
  assert.ok(ogImage?.startsWith(`${base}/og/b/${id}.png?v=`), 'the link preview points to the room card on this origin');
  const card = await fetch(ogImage);
  assert.equal(card.status, 200);
  assert.equal(card.headers.get('content-type'), 'image/png');
  assert.deepEqual([...new Uint8Array(await card.arrayBuffer()).slice(1, 4)], [...Buffer.from('PNG')]);
  assert.equal((await fetch(`${base}/og/b/zzzzzz.png`)).status, 404);
  assert.match(await (await fetch(`${base}/b/zzzzzz`)).text(), /<title>Token Clash<\/title>/, 'an unknown room keeps the generic page');

  assert.equal((await call(`/api/challenges/${id}/accept`, { method: 'POST', token: a.data.token })).status, 400);
  assert.equal((await call(`/api/challenges/${id}/accept`, { method: 'POST' })).status, 401);

  const battles = async () => (await fetch(`${base}/healthz/battles`)).text();
  assert.equal(await battles(), '0');
  const host = player(id, a.data.token);
  await new Promise<any>((r) => host.ws.on('open', r));
  await new Promise<any>((r) => setTimeout(r, 100));
  assert.equal((await call(`/api/challenges/${id}/accept`, { method: 'POST', token: b.data.token })).status, 200);
  assert.equal(await battles(), '1');
  const guest = player(id, b.data.token);
  const preview = await new Promise<any>((r) => guest.ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.preview) r(m.preview); }));
  const countdown = host.frames.find((f) => f.type === 'countdown');
  assert.deepEqual(countdown.players.map((p) => p.name), ['Ana', 'Beto <b>']);
  assert.equal(countdown.you, 0);
  assert.ok(countdown.ms > 0 && countdown.ms <= 300);
  const hostParty = preview.sides[0].party;
  assert.ok(hostParty.length >= 1 && hostParty.every((f) => f.name && f.sprite && f.types?.length && !f.moves && !f.abilityInfo && !f.stats));
  assert.ok(preview.sides[1].party.every((f) => f.moves && f.stats));
  const spectator = player(id, null);

  const [endA, endB, endS] = await Promise.all([host.ended, guest.ended, spectator.ended]);
  assert.equal(endA.state.winner, endB.state.winner);
  assert.equal(endA.you, 0);
  assert.equal(endB.you, 1);
  assert.equal(endS.you, null);
  assert.ok(host.frames.some((f) => f.events?.some((e) => e.type === 'damage')));
  [host, guest, spectator].forEach((p) => p.ws.close());

  await new Promise<any>((r) => setTimeout(r, 300));
  const done = await call(`/api/challenges/${id}`);
  assert.equal(done.data.challenge.status, 'finished');
  assert.equal(await battles(), '0');
  assert.ok(done.data.challenge.final);
  const lb = await call('/api/leaderboard');
  const total = lb.data.trainers.reduce((n, t) => n + t.wins + t.losses, 0);
  assert.equal(total, 2);
  assert.equal(lb.data.trainers.find((t) => t.name.startsWith('Beto')).name, 'Beto <b>');
  const [winnerId, loserId] = endA.state.winner === 0 ? [a.data.me.id, b.data.me.id] : [b.data.me.id, a.data.me.id];
  const rated = [[winnerId, 1016], [loserId, 984]];
  assert.deepEqual(lb.data.trainers.filter((t) => t.elo !== null).map((t) => [t.id, t.elo]), rated, 'the first duel moves both players 16 Elo points');
  assert.equal((await call(`/api/challenges/${id}/accept`, { method: 'POST', token: b.data.token })).status, 409);

  assert.equal((await fetch(`${base}/stats`)).status, 200);
  const stats = await call('/api/stats');
  assert.equal(stats.data.totals.battles, 1);
  assert.deepEqual(stats.data.ranking.map((row) => [row.id, row.elo]), rated);
  assert.equal(stats.data.recent[0].id, id);
  assert.ok(stats.data.topMons.length >= 1);
  assert.equal(typeof stats.data.live.battles, 'number');
  assert.equal(stats.data.live.version, versioned[1], 'the stats page reports the same deploy version the assets carry');
  assert.equal(stats.data.totals.activeNow, 1);
  const profile = (await call(`/api/stats/trainers/${a.data.me.id}`)).data.trainer;
  assert.equal(profile.name, 'Ana');
  assert.equal(profile.record.games, 1);
  assert.equal(profile.record.elo, winnerId === a.data.me.id ? 1016 : 984);
  assert.equal(profile.recent[0].id, id);
  assert.equal(profile.recent[0].rival.name, 'Beto <b>');
  assert.equal(profile.using.ball.key, 'pb');
  assert.equal(profile.contributor, false);
  assert.ok(!('roster' in profile), 'the collection stays private');
  assert.equal((await call('/api/stats/trainers/nadie')).status, 404);
  const directory = (await call('/api/stats/trainers')).data.trainers;
  assert.deepEqual(directory.map((row) => row.name), ['Ana', 'Beto <b>']);
  assert.ok(directory.every((row) => !('roster' in row) && !('balance' in row)));
  assert.ok(directory.every((row) => row.contributor === false) && lb.data.trainers.every((t) => t.contributor === false) && stats.data.ranking.every((row) => row.contributor === false));
  assert.equal((await fetch(`${base}/entrenador/${a.data.me.id}`)).status, 200);

  const pokedex = (await call('/api/pokedex', { token: a.data.token })).data.pokedex;
  assert.ok(pokedex.registered > 0);
  const mon = a.data.me.roster[0].uid;
  const detail = await call(`/api/me/mons/${mon}`, { token: a.data.token });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.mon.uid, mon);
  assert.ok(detail.data.mon.movepool.length > 0);
  assert.equal((await call('/api/me/mons/nadie', { token: a.data.token })).status, 404);
  const nature = detail.data.mon.natureOptions.find((option: { key: string }) => option.key !== detail.data.mon.currentNature.key).key;
  const edited = await call(`/api/me/mons/${mon}`, { method: 'PUT', token: a.data.token, body: { nature } });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.mon.currentNature.key, nature);
  assert.equal((await call(`/api/me/mons/${mon}`, { token: a.data.token })).data.mon.currentNature.key, nature, 'the editor reads back the saved nature');
  const refused = await call(`/api/me/mons/${mon}`, { method: 'DELETE', token: a.data.token });
  assert.deepEqual([refused.status, refused.data], [405, { error: 'Método no permitido' }]);
  assert.equal((await call('/api/me/mons/nadie', { method: 'DELETE', token: a.data.token })).status, 404);
  assert.equal((await call(`/api/me/mons/${mon}`, { method: 'DELETE' })).status, 401);
});

test('random battle rolls a party from each collection', async () => {
  const a = await call('/api/import', { method: 'POST', body: { name: 'Dados', save, ...newAccount() } });
  const b = await call('/api/import', { method: 'POST', body: { name: 'Suerte', save, ...newAccount() } });
  await call('/api/me', { method: 'PUT', token: a.data.token, body: { team: [a.data.me.roster[0].uid] } });
  const ch = await call('/api/challenges', { method: 'POST', token: a.data.token, body: { mode: 'random' } });
  const id = ch.data.challenge.id;
  assert.equal(ch.data.challenge.mode, 'random');
  assert.deepEqual(ch.data.challenge.hostTeam, []);
  assert.equal(ch.data.challenge.hostTeamSize, 4);
  assert.match(await (await fetch(`${base}/b/${id}`)).text(), /los dados sortean 6 Pokémon de la colección de cada uno/, 'the share link says how many Pokémon the dice draw');

  const host = player(id, a.data.token);
  await new Promise<any>((r) => host.ws.on('open', r));
  await new Promise<any>((r) => setTimeout(r, 100));
  assert.equal((await call(`/api/challenges/${id}/accept`, { method: 'POST', token: b.data.token })).status, 200);
  const guest = player(id, b.data.token);
  const preview = await new Promise<any>((r) => {
    const seen = host.frames.find((f) => f.preview);
    if (seen) return r(seen.preview);
    host.ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.preview) r(m.preview); });
  });
  assert.equal(preview.mode, 'random');
  assert.equal(preview.sides[0].party.length, 4);
  assert.equal(new Set(preview.sides[0].party.map((f) => f.uid)).size, 4);

  const end = await host.ended;
  assert.ok(end.state.winner === 0 || end.state.winner === 1 || end.state.winner === null);
  host.ws.close();
  guest.ws.close();
  const mine = await call('/api/me/challenges', { token: a.data.token });
  assert.equal(mine.data.challenges.find((c) => c.id === id).mode, 'random');
});

test('a battle against the AI starts at once and stays out of the ranking and the history', async () => {
  const a = await call('/api/import', { method: 'POST', body: { name: 'Solo', save, ...newAccount() } });
  for (const mode of ['team', 'random']) {
    const ch = await call('/api/challenges', { method: 'POST', token: a.data.token, body: { mode, ai: 'veryhard' } });
    assert.equal(ch.status, 200);
    assert.equal(ch.data.challenge.status, 'active');
    assert.equal(ch.data.challenge.ai, 'veryhard');
    assert.match(ch.data.challenge.guest.name, / ai - muy difícil$/);
    const host = player(ch.data.challenge.id, a.data.token);
    const preview = await new Promise<any>((r) => host.ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.preview) r(m.preview); }));
    assert.equal(preview.sides[1].ready, false, 'the AI takes its time to pick');
    assert.ok(preview.sides[1].party.length === 6);
    await new Promise<any>((r) => host.ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.preview?.sides[1].ready) r(undefined); }));
    const end = await host.ended;
    assert.ok(end.state.winner === 0 || end.state.winner === 1 || end.state.winner === null);
    host.ws.close();
  }
  const me = await call('/api/me', { token: a.data.token });
  assert.equal(me.data.me.wins + me.data.me.losses, 0);
  const list = await call('/api/me/challenges', { token: a.data.token });
  assert.deepEqual(list.data.challenges, []);
});

test('the rooms where a player has a seat are listed until they close, so leaving the page does not lose them', async () => {
  const { token } = (await call('/api/import', { method: 'POST', body: { name: 'Vuelve', save, ...newAccount() }, ip: '10.9.0.21' })).data;
  const seated = async () => (await call('/api/me/rooms', { token })).data.rooms;
  assert.deepEqual(await seated(), []);
  const opened = (await call('/api/challenges', { method: 'POST', token, body: { visibility: 'private' } })).data.challenge.id;
  const tournament = (await call('/api/tournaments', { method: 'POST', token, body: { size: 4, visibility: 'private' } })).data.tournament.id;
  const party = (await call('/api/parties', { method: 'POST', token, body: { format: 'duo' } })).data.party.id;
  assert.deepEqual(await seated(), [{ kind: 'battle', id: opened, open: true }, { kind: 'tournament', id: tournament }, { kind: 'queue', id: party, format: 'duo' }]);
  await call(`/api/challenges/${opened}`, { method: 'DELETE', token });
  await call(`/api/tournaments/${tournament}/leave`, { method: 'POST', token });
  assert.deepEqual(await seated(), [{ kind: 'queue', id: party, format: 'duo' }]);
  const fight = (await call('/api/challenges', { method: 'POST', token, body: { ai: 'easy' } })).data.challenge.id;
  assert.deepEqual((await seated())[0], { kind: 'battle', id: fight, open: false });
});

test('a doubles battle against the AI: the player orders both slots, aims a move, replaces its own fallen slot and plays to the end', async () => {
  const account = await call('/api/import', { method: 'POST', body: { name: 'Doble', save, ...newAccount() }, ip: '10.9.0.20' });
  const { token } = account.data;
  const duo = await call('/api/challenges', { method: 'POST', token, body: { format: 'duo', ai: 'easy' } });
  assert.equal(duo.status, 400);
  const humans = await call('/api/challenges', { method: 'POST', token, body: { format: 'doubles' } });
  assert.equal(humans.status, 400);
  const skynet = await call('/api/challenges', { method: 'POST', token, body: { format: 'doubles', ai: 'skynet' } });
  assert.equal(skynet.status, 400);
  assert.equal(skynet.data.error, 'Skynet todavía no juega dobles.');
  const created = await call('/api/challenges', { method: 'POST', token, body: { format: 'doubles', ai: 'easy' } });
  assert.equal(created.status, 200);
  assert.equal(created.data.challenge.status, 'active');
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const seen = { needed: 0, ordersForBoth: 0, aimed: 0, replaced: 0, refusedSent: 0, errors: [] as string[] };
  const waitingForReplacement: number[] = [];
  let prompt = 0;
  let answered = -1;
  const foeAim = (choice: any, side: number) => {
    const aimed = choice.aims.find((aim: any) => aim.options.some((option: any) => option.side !== side));
    return aimed && { type: 'move', move: aimed.move, aim: aimed.options.find((option: any) => option.side !== side) };
  };
  const partnerStrike = (choice: any, side: any, you: number) => {
    const { moves } = side.team[side.slots[choice.at.slot].fighter];
    const strikes = choice.aims.flatMap((aim: any) => {
      const partner = aim.options.find((option: any) => option.side === you && option.slot !== choice.at.slot);
      return partner && moves[aim.move].kind === 'attack' ? [{ type: 'move', move: aim.move, aim: partner }] : [];
    });
    return strikes.sort((first: any, second: any) => moves[second.move].power - moves[first.move].power)[0];
  };
  const send = (message: object) => ws.send(JSON.stringify(message));
  const end = new Promise<any>((resolve) => {
    ws.on('open', () => send({ type: 'hello', room: created.data.challenge.id, token }));
    ws.on('message', (raw) => {
      const frame = JSON.parse(String(raw));
      if (frame.type === 'error') seen.errors.push(frame.error);
      const mine = frame.preview && frame.you != null ? frame.preview.sides[frame.you] : null;
      if (mine && !mine.ready) {
        seen.needed = mine.needed;
        send({ type: 'pick', picks: mine.party.slice(0, mine.needed).map((_: unknown, i: number) => i) });
      }
      if (frame.type === 'start' || frame.type === 'events') prompt++;
      for (const event of frame.events ?? []) if (event.type === 'replace' && event.side === frame.you) waitingForReplacement.push(event.slot);
      if (frame.state?.status === 'finished') return resolve(frame);
      if (!frame.choices?.length || answered === prompt) return;
      answered = prompt;
      const { phase, turn } = frame.state;
      if (phase === 'replace')
        for (const choice of frame.choices) {
          const index = waitingForReplacement.indexOf(choice.at.slot);
          assert.ok(index !== -1, `slot ${choice.at.slot} is asked to be replaced after it fell`);
          waitingForReplacement.splice(index, 1);
          seen.replaced++;
        }
      if (phase === 'choose' && frame.choices.length === 2) {
        seen.ordersForBoth++;
        if (turn === 1) {
          send({ type: 'act', actions: [frame.choices[0].actions[0]] });
          seen.refusedSent++;
          const shared = frame.choices[0].actions.find((action: any) => action.type === 'switch' && frame.choices[1].actions.some((other: any) => other.type === 'switch' && other.to === action.to));
          if (shared) {
            send({ type: 'act', actions: [shared, shared] });
            seen.refusedSent++;
          }
        }
      }
      const fellingItsOwn = phase === 'choose' && turn > 1 && seen.replaced === 0;
      const taken = new Set<number>();
      const actions = frame.choices.map((choice: any) => {
        const bench = choice.actions.find((action: any) => action.type === 'switch' && !taken.has(action.to));
        const aimed = phase === 'choose' && !fellingItsOwn ? foeAim(choice, frame.you) : undefined;
        const strike = fellingItsOwn ? partnerStrike(choice, frame.state.sides[frame.you], frame.you) : undefined;
        const move = choice.actions.find((option: any) => option.type === 'move');
        const action = aimed ?? strike ?? move ?? bench;
        if (aimed) seen.aimed++;
        if (action.type === 'switch') taken.add(action.to);
        return action;
      });
      send({ type: 'act', actions });
    });
  });
  const finished = await end;
  ws.close();
  assert.equal(seen.needed, 4);
  assert.equal(finished.state.slots, 2);
  assert.deepEqual(finished.state.sides.map((side: any) => side.team.length), [4, 4]);
  assert.ok(finished.state.turn > 1);
  assert.ok(finished.state.winner === 0 || finished.state.winner === 1 || finished.state.winner === null);
  assert.ok(seen.ordersForBoth > 0, 'the player ordered both slots at once');
  assert.ok(seen.aimed > 0, 'at least one move was aimed at a foe');
  assert.ok(seen.replaced > 0, 'the player replaced a fallen slot of its own');
  assert.deepEqual(waitingForReplacement, [], 'every fallen slot of the player was asked for and replaced');
  assert.deepEqual(seen.errors, Array.from({ length: seen.refusedSent }, () => 'Acción inválida'));
});

function queuer(partyId: string, token: string): { ws: WebSocket; frames: any[]; matched: Promise<string>; searching: Promise<void> } {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const frames: any[] = [];
  let resolveMatched: (room: string) => void;
  let resolveSearching: () => void;
  const matched = new Promise<string>((resolve) => (resolveMatched = resolve));
  const searching = new Promise<void>((resolve) => (resolveSearching = resolve));
  ws.on('open', () => ws.send(JSON.stringify({ type: 'party', id: partyId, token })));
  ws.on('message', (raw) => {
    const frame = JSON.parse(String(raw));
    frames.push(frame);
    const state = frame.party?.state;
    if (state?.kind === 'gathering') ws.send(JSON.stringify({ type: 'party-search' }));
    if (state?.kind === 'searching') resolveSearching();
    if (state?.kind === 'matched') resolveMatched(state.room);
  });
  return { ws, frames, matched, searching };
}

function doublesPlayer(room: string, token: string): { ws: WebSocket; ended: Promise<any> } {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const send = (message: object) => ws.send(JSON.stringify(message));
  let prompt = 0;
  let answered = -1;
  const ended = new Promise<any>((resolve) => {
    ws.on('open', () => send({ type: 'hello', room, token }));
    ws.on('message', (raw) => {
      const frame = JSON.parse(String(raw));
      const mine = frame.preview && frame.you != null ? frame.preview.sides[frame.you] : null;
      if (mine && !mine.ready) send({ type: 'pick', picks: mine.party.slice(0, mine.needed).map((_: unknown, i: number) => i) });
      if (frame.type === 'start' || frame.type === 'events') prompt++;
      if (frame.state?.status === 'finished') return resolve(frame);
      if (!frame.choices?.length || answered === prompt) return;
      answered = prompt;
      const taken = new Set<number>();
      const actions = frame.choices.map((choice: any) => {
        const action = choice.actions.find((option: any) => option.type === 'move') ?? choice.actions.find((option: any) => option.type === 'switch' && !taken.has(option.to));
        if (action?.type === 'switch') taken.add(action.to);
        return action ?? null;
      });
      send({ type: 'act', actions });
    });
  });
  return { ws, ended };
}

test('the solo queue: two trainers meet in one doubles battle and a lone one plays the AI instead', async () => {
  const [ana, beto, caro] = await Promise.all(['ColaAna', 'ColaBeto', 'ColaCaro'].map((name, i) => call('/api/import', { method: 'POST', body: { name, save, ...newAccount() }, ip: `10.9.1.${i + 1}` })));
  const openParty = (token: string | undefined, body: object = { format: 'doubles' }) => call('/api/parties', { method: 'POST', token, body });
  assert.equal((await openParty(undefined)).status, 401);
  assert.equal((await openParty(ana.data.token, { format: 'singles' })).status, 400);

  const anaParty = await openParty(ana.data.token);
  assert.equal(anaParty.status, 200);
  assert.deepEqual(anaParty.data.party.state, { kind: 'gathering' });
  assert.deepEqual(anaParty.data.party.members, [{ id: ana.data.me.id, name: 'ColaAna', online: false }]);
  const stranger = queuer(anaParty.data.party.id, beto.data.token);
  const anaQueue = queuer(anaParty.data.party.id, ana.data.token);
  await anaQueue.searching;
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(stranger.frames, [{ type: 'foreign' }]);
  assert.ok(!anaQueue.frames.some((frame) => frame.party?.state.kind === 'matched'), 'a lone searcher waits');
  stranger.ws.close();

  const betoParty = await openParty(beto.data.token);
  const betoQueue = queuer(betoParty.data.party.id, beto.data.token);
  const [anaRoom, betoRoom] = await Promise.all([anaQueue.matched, betoQueue.matched]);
  assert.equal(anaRoom, betoRoom);
  anaQueue.ws.close();
  betoQueue.ws.close();
  const challenge = await call(`/api/challenges/${anaRoom}`, { token: ana.data.token });
  assert.deepEqual([challenge.data.challenge.status, challenge.data.challenge.ai ?? null], ['active', null]);
  const [anaEnd, betoEnd] = await Promise.all([doublesPlayer(anaRoom, ana.data.token), doublesPlayer(betoRoom, beto.data.token)].map((player) => player.ended.finally(() => player.ws.close())));
  assert.equal(anaEnd.state.slots, 2);
  assert.deepEqual(anaEnd.state.sides.map((side: any) => side.team.length), [4, 4]);
  assert.equal(anaEnd.state.winner, betoEnd.state.winner);
  for (const player of [ana, beto]) {
    const me = await call('/api/me', { token: player.data.token });
    assert.equal(me.data.me.wins + me.data.me.losses, 0, 'doubles stay out of the singles ranking');
    const history = await call('/api/me/challenges', { token: player.data.token });
    assert.deepEqual(history.data.challenges.map((past: any) => [past.id, past.format]), [[anaRoom, 'doubles']]);
  }

  const replaced = await openParty(caro.data.token);
  const replacedQueue = queuer(replaced.data.party.id, caro.data.token);
  await replacedQueue.searching;
  const caroParty = await openParty(caro.data.token);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(replacedQueue.frames.at(-1).party.state.kind, 'closed', 'opening a new party leaves the old one');
  replacedQueue.ws.close();
  const caroQueue = queuer(caroParty.data.party.id, caro.data.token);
  await caroQueue.searching;
  const refusals = () => caroQueue.frames.filter((frame) => frame.type === 'party-refused').map((frame) => [frame.action, frame.error]);
  caroQueue.ws.send(JSON.stringify({ type: 'party-ai', level: 'skynet' }));
  caroQueue.ws.send(JSON.stringify({ type: 'party-ai', level: 'easy' }));
  const aiRoom = await caroQueue.matched;
  assert.deepEqual(refusals(), [['ai', 'Skynet todavía no juega dobles.']]);
  caroQueue.ws.close();
  const aiBattle = await call(`/api/challenges/${aiRoom}`, { token: caro.data.token });
  assert.deepEqual([aiBattle.data.challenge.status, aiBattle.data.challenge.ai], ['active', 'easy']);
  const aiPlayer = doublesPlayer(aiRoom, caro.data.token);
  const aiEnd = await aiPlayer.ended;
  aiPlayer.ws.close();
  assert.equal(aiEnd.state.slots, 2);
});

function tableMember(partyId: string, token: string): { frames: any[]; matched: Promise<string>; seated: (count: number) => Promise<void>; send: (message: object) => void; close: () => void } {
  const frames: any[] = [];
  let resolveMatched: (room: string) => void;
  const matched = new Promise<string>((resolve) => (resolveMatched = resolve));
  const waiters: { count: number; resolve: () => void }[] = [];
  let ws: WebSocket;
  const connect = (id: string) => {
    ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    ws.on('open', () => ws.send(JSON.stringify({ type: 'party', id, token })));
    ws.on('message', (raw) => {
      const frame = JSON.parse(String(raw));
      frames.push(frame);
      const party = frame.party;
      if (!party) return;
      const humans = party.seats.filter((seat: any) => seat && !seat.ai && seat.online).length;
      for (const waiter of waiters) if (humans >= waiter.count) waiter.resolve();
      if (party.state.kind === 'matched') resolveMatched(party.state.room);
    });
  };
  connect(partyId);
  return {
    frames,
    matched,
    seated: (count) => new Promise<void>((resolve) => waiters.push({ count, resolve })),
    send: (message) => ws.send(JSON.stringify(message)),
    close: () => ws.close(),
  };
}

test('the 2 vs 2 room: a friend by the link, two players from Salas abiertas, a full battle, and a rematch against seated AIs', async () => {
  const names = ['DuoAna', 'DuoCaro', 'DuoBeto', 'DuoDani', 'DuoEli'];
  const [ana, caro, beto, dani, eli] = await Promise.all(names.map((name, i) => call('/api/import', { method: 'POST', body: { name, save, ...newAccount() }, ip: `10.9.2.${i + 1}` })));
  const openRoom = (token: string, body: object = {}) => call('/api/parties', { method: 'POST', token, body: { format: 'duo', ...body } });
  const home = await openRoom(ana.data.token, { visibility: 'public' });
  assert.equal(home.status, 200);
  assert.deepEqual([home.data.party.format, home.data.party.mode, home.data.party.seats.length, home.data.party.state], ['duo', 'team', 4, { kind: 'gathering' }]);
  const homeId = home.data.party.id;
  const listedRoom = async () => (await call('/api/rooms', { token: beto.data.token })).data.rooms.find((room: any) => room.id === homeId);
  assert.equal((await fetch(`${base}/cola/${homeId}?formato=duo`)).status, 200, 'the invite link opens the room page');
  const anaSeat = tableMember(homeId, ana.data.token);
  const caroSeat = tableMember(homeId, caro.data.token);
  await anaSeat.seated(2);
  assert.deepEqual(await listedRoom().then((room) => room && [room.kind, room.size, room.filled]), ['party', 4, 2], 'a public room shows in Salas abiertas');
  const betoSeat = tableMember(homeId, beto.data.token);
  await anaSeat.seated(3);
  const daniSeat = tableMember(homeId, dani.data.token);
  const rooms = await Promise.all([anaSeat, caroSeat, betoSeat, daniSeat].map((member) => member.matched));
  assert.equal(new Set(rooms).size, 1, 'all four meet in one room');
  for (const member of [anaSeat, caroSeat, betoSeat, daniSeat]) member.close();
  const late = tableMember(homeId, eli.data.token);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(late.frames, [{ type: 'refused', error: 'Esta sala ya no está buscando jugadores.' }]);
  late.close();

  const [room] = rooms;
  const ends = await Promise.all([ana, caro, beto, dani].map((player) => doublesPlayer(room, player.data.token)).map((player) => player.ended.finally(() => player.ws.close())));
  assert.equal(new Set(ends.map((end) => end.state.winner)).size, 1, 'everyone saw the same result');
  assert.deepEqual(ends[0].state.sides.map((side: any) => side.team.length), [6, 6], 'three each');
  assert.deepEqual(ends[0].state.seats.map((seat: any) => [seat.name, seat.side]), [['DuoAna', 0], ['DuoBeto', 1], ['DuoCaro', 0], ['DuoDani', 1]]);
  const history = await call('/api/me/challenges', { token: caro.data.token });
  assert.deepEqual(history.data.challenges.map((past: any) => [past.id, past.format, past.partner, past.opponent, past.opponentPartner]), [[room, 'duo', 'DuoAna', 'DuoBeto', 'DuoDani']]);
  for (const player of [ana, caro]) {
    const me = await call('/api/me', { token: player.data.token });
    assert.equal(me.data.me.wins + me.data.me.losses, 0, '2 vs 2 stays out of the ranking');
  }

  const rematch = (token: string) => openRoom(token, { rematchOf: room });
  const again = await rematch(ana.data.token);
  const rejoined = await rematch(caro.data.token);
  assert.deepEqual([rejoined.data.party.id, rejoined.data.party.seats.map((seat: any) => seat?.name ?? null)], [again.data.party.id, ['DuoAna', 'DuoCaro', null, null]], 'the partner sits beside again');
  const leader = tableMember(again.data.party.id, ana.data.token);
  const friend = tableMember(again.data.party.id, caro.data.token);
  await Promise.all([leader.seated(2), friend.seated(2)]);
  leader.send({ type: 'party-seat-ai', seat: 2, level: 'easy' });
  leader.send({ type: 'party-seat-ai', seat: 3, level: 'easy' });
  const [aiRoom] = await Promise.all([leader.matched, friend.matched]);
  leader.close();
  friend.close();
  const aiBattle = await call(`/api/challenges/${aiRoom}`, { token: ana.data.token });
  assert.deepEqual([aiBattle.data.challenge.ai ?? null, aiBattle.data.challenge.format], [null, 'duo']);
  const aiEnds = await Promise.all([ana, caro].map((player) => doublesPlayer(aiRoom, player.data.token)).map((player) => player.ended.finally(() => player.ws.close())));
  assert.deepEqual(aiEnds[0].state.sides.map((side: any) => side.team.length), [6, 6]);
  assert.deepEqual(aiEnds[0].state.seats.map((seat: any) => seat.side), [0, 1, 0, 1]);
});

test('a Tower climb: the lab, a floor fought against the AI, the rest after it and giving up', async () => {
  const a = await call('/api/import', { method: 'POST', ip: '203.0.113.40', body: { name: 'Escalador', save, ...newAccount() } });
  const token = a.data.token;
  assert.equal((await call('/api/tower', { token })).data.run, null);
  const started = await call('/api/tower', { method: 'POST', token, body: { difficulty: 'easy', length: 10 } });
  assert.equal(started.status, 200);
  const run = started.data.run;
  assert.equal(run.status, 'drafting');
  assert.ok(run.offers.length >= run.starters && run.offers.every((offer: any) => offer.level === 5));
  assert.equal((await call('/api/tower', { method: 'POST', token, body: { difficulty: 'easy', length: 10 } })).status, 409);
  const drafted = await call('/api/tower/draft', { method: 'POST', token, body: { offers: run.offers.slice(0, run.starters).map((offer: any) => offer.id) } });
  assert.equal(drafted.data.run.status, 'climbing');
  assert.equal(drafted.data.run.current.number, 1);
  assert.equal((await call('/api/tower/fight', { method: 'POST', token })).status, 409, 'first choose a way');
  assert.equal(drafted.data.run.rooms[0].kind, 'trainer');
  const chosen = await call('/api/tower/room', { method: 'POST', token, body: { room: 'trainer' } });
  assert.equal(chosen.data.run.room, 'trainer');
  const fight = await call('/api/tower/fight', { method: 'POST', token });
  assert.equal(fight.status, 200);
  assert.equal((await call('/api/tower/fight', { method: 'POST', token })).data.challengeId, fight.data.challengeId, 'the same battle while it lasts');
  const room = await call(`/api/challenges/${fight.data.challengeId}`, { token });
  assert.equal(room.data.challenge.staging.returnTo, '/torre');
  assert.equal(room.data.challenge.staging.label, 'Torre · Piso 1');
  assert.ok(room.data.challenge.staging.guestSays.lose && room.data.challenge.staging.guestSays.win, 'the rival says something whether it loses or wins');
  assert.equal(room.data.challenge.hostTeam[0].level, 5);
  const host = player(fight.data.challengeId, token);
  const end = await host.ended;
  host.ws.close();
  let after = await call('/api/tower', { token });
  for (let i = 0; i < 20 && after.data.run?.status === 'climbing'; i++) {
    await new Promise((r) => setTimeout(r, 50));
    after = await call('/api/tower', { token });
  }
  if (end.state.winner === 0) {
    assert.equal(after.data.run.status, 'resting');
    assert.equal(after.data.run.cleared, 1);
    assert.ok(after.data.run.rewards.length);
    const rerolled = await call('/api/tower/reroll', { method: 'POST', token });
    assert.equal(rerolled.data.run.rerolls, 0);
    assert.equal((await call('/api/tower/reroll', { method: 'POST', token })).status, 409);
    const moved = await call('/api/tower/move-on', { method: 'POST', token });
    assert.equal(moved.data.run.status, 'climbing');
    assert.equal(moved.data.run.current.number, 2);
    const abandoned = await call('/api/tower', { method: 'DELETE', token });
    assert.equal(abandoned.data.run.status, 'abandoned');
    assert.ok((await call('/api/tower/records')).data.records.some((record: any) => record.name === 'Escalador' && record.cleared === 1));
  } else {
    assert.equal(after.data.run, null);
    assert.equal(after.data.last.status, 'lost');
  }
  assert.equal((await call('/api/tower', { token })).data.run, null);
  assert.equal((await call('/api/me', { token })).data.me.wins, 0, 'the Tower stays out of the ranking');
});

test('a Tower team is edited before its first fight, and the rest after a floor stays closed until then', async () => {
  const { token } = (await call('/api/import', { method: 'POST', ip: '203.0.113.41', body: { name: 'Entrenadora', save, ...newAccount() } })).data;
  const started = (await call('/api/tower', { method: 'POST', token, body: { difficulty: 'easy', length: 10 } })).data.run;
  const drafted = (await call('/api/tower/draft', { method: 'POST', token, body: { offers: started.offers.slice(0, started.starters).map((offer: any) => offer.id) } })).data.run;
  assert.equal(drafted.status, 'climbing');
  assert.ok(drafted.party.length >= 2);
  const [kept, released] = drafted.party;
  const refusal = async (request: ReturnType<typeof call>) => {
    const reply = await request;
    return [reply.status, reply.data.error];
  };
  assert.deepEqual(await refusal(call('/api/tower/reward', { method: 'POST', token, body: { reward: 'nada', uid: kept.uid } })), [409, 'No hay premios que tomar ahora.']);
  assert.deepEqual(await refusal(call('/api/tower/recruit', { method: 'POST', token, body: { offer: 'nada' } })), [409, 'No hay nadie que reclutar ahora.']);
  assert.deepEqual(await refusal(call('/api/tower/decline-recruits', { method: 'POST', token })), [409, 'No hay nadie que reclutar ahora.']);
  assert.deepEqual(await refusal(call(`/api/tower/party/${kept.uid}/hold`, { method: 'DELETE', token })), [400, 'Ese Pokémon no tiene su evolución detenida.']);
  const held = await call(`/api/tower/party/${kept.uid}/hold`, { method: 'POST', token });
  assert.ok(held.status === 200 || held.data.error === 'Ese Pokémon ya no evoluciona.', 'a Pokémon that still evolves can be kept as it is');
  if (held.status === 200) {
    assert.equal(held.data.run.party.find((mon: any) => mon.uid === kept.uid).evolutionHeld, true);
    assert.equal((await call(`/api/tower/party/${kept.uid}/hold`, { method: 'DELETE', token })).data.run.party.find((mon: any) => mon.uid === kept.uid).evolutionHeld, false);
  }

  const move = kept.equipped[0];
  const edited = await call(`/api/tower/party/${kept.uid}`, { method: 'PUT', token, body: { moves: [move] } });
  assert.equal(edited.status, 200);
  assert.deepEqual(edited.data.run.party.find((mon: any) => mon.uid === kept.uid).equipped, [move]);
  const unknownMove = await call(`/api/tower/party/${kept.uid}`, { method: 'PUT', token, body: { moves: ['nada'] } });
  assert.deepEqual([unknownMove.status, unknownMove.data.error], [400, 'Elige entre 1 y 4 movimientos que conozca.']);

  const release = await call(`/api/tower/party/${released.uid}`, { method: 'DELETE', token });
  assert.equal(release.status, 200);
  const party = (await call('/api/tower', { token })).data.run.party;
  assert.equal(party.length, drafted.party.length - 1);
  assert.ok(!party.some((mon: any) => mon.uid === released.uid), 'the released Pokémon leaves the climb');
  assert.deepEqual(party.find((mon: any) => mon.uid === kept.uid).equipped, [move], 'the edit lasts');
  assert.equal((await call('/api/tower', { method: 'DELETE', token })).data.run.status, 'abandoned');
});

test('against Skynet, Jev picks the AI\'s actions and the battle ends', async () => {
  const a = await call('/api/import', { method: 'POST', body: { name: 'Sarah', save, ...newAccount() } });
  assert.ok(a.data.me.aiLevels.includes('skynet'));
  const ch = await call('/api/challenges', { method: 'POST', token: a.data.token, body: { mode: 'team', ai: 'skynet' } });
  assert.equal(ch.status, 200);
  assert.match(ch.data.challenge.guest.name, / ai - skynet$/);
  const first = jevCalls.length;
  const host = player(ch.data.challenge.id, a.data.token);
  const end = await host.ended;
  host.ws.close();
  assert.ok(end.state.winner === 0 || end.state.winner === 1 || end.state.winner === null);
  const mine = jevCalls.slice(first);
  assert.ok(mine.length > 0, 'Jev was never asked');
  assert.ok(mine.every((c) => c.auth === `Bearer ${FAKE_JEV_KEY}`));
  assert.ok(!JSON.stringify(mine.map((c) => c.body)).includes('Sarah'), 'trainer name sent to Jev');
});

test('a player who surrenders loses at once, and it counts in the ranking', async () => {
  const a = await call('/api/import', { method: 'POST', body: { name: 'Rendida', save, ...newAccount() }, ip: '10.9.0.1' });
  const b = await call('/api/import', { method: 'POST', body: { name: 'Ganadora', save, ...newAccount() }, ip: '10.9.0.2' });
  const id = (await call('/api/challenges', { method: 'POST', token: a.data.token, body: { visibility: 'private' } })).data.challenge.id;
  await call(`/api/challenges/${id}/accept`, { method: 'POST', token: b.data.token });
  const quitter = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  let surrendered = false;
  const ended = new Promise<any>((r) => quitter.on('message', (raw) => {
    const m = JSON.parse(String(raw));
    if (m.state?.status === 'finished') r(m);
    if (m.type === 'lobby' && !m.players[m.you].ready) quitter.send(JSON.stringify({ type: 'set-ready', ready: true }));
    const mine = m.preview && m.you != null ? m.preview.sides[m.you] : null;
    if (mine && !mine.ready) quitter.send(JSON.stringify({ type: 'pick', picks: mine.party.slice(0, mine.needed).map((_, i) => i) }));
    if (m.actions?.length && !surrendered) {
      surrendered = true;
      quitter.send(JSON.stringify({ type: 'surrender' }));
    }
  }));
  quitter.on('open', () => quitter.send(JSON.stringify({ type: 'hello', room: id, token: a.data.token })));
  const rival = player(id, b.data.token);
  const end = await ended;
  assert.equal(end.state.winner, 1);
  assert.deepEqual(end.events.at(-1), { type: 'end', winner: 1, reason: 'forfeit' });
  [quitter, rival.ws].forEach((ws) => ws.close());
  await new Promise<any>((r) => setTimeout(r, 200));
  assert.equal((await call(`/api/challenges/${id}`)).data.challenge.winnerId, b.data.me.id);
  assert.equal((await call('/api/me', { token: a.data.token })).data.me.losses, 1);
  assert.equal((await call('/api/me', { token: b.data.token })).data.me.wins, 1);
});

test('timeouts auto-play so a battle always ends', async (context) => {
  const fast = appProcess({ ...FAST_TIMINGS, TURN_MS: '150', PREVIEW_MS: '150', ABSENT_MS: '150', MATCH_MS: '100', REVEAL_MS: '50', TRUST_CF_CONNECTING_IP: '1', JEV_API_KEY: '', JEV_API_URL: '' }, 23000);
  context.after(() => fast.kill());
  await fast.start();
  const a = await call('/api/import', { method: 'POST', body: { name: 'Lento', save, ...newAccount() }, server: fast });
  const b = await call('/api/import', { method: 'POST', body: { name: 'Ausente', save, ...newAccount() }, server: fast });
  const id = (await call('/api/challenges', { method: 'POST', token: a.data.token, body: {}, server: fast })).data.challenge.id;
  await call(`/api/challenges/${id}/accept`, { method: 'POST', token: b.data.token, server: fast });
  const presses = [a, b].map((p) => {
    const ws = new WebSocket(`ws://127.0.0.1:${fast.port}/ws`);
    ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', room: id, token: p.data.token })));
    ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.type === 'lobby' && !m.players[m.you].ready) ws.send(JSON.stringify({ type: 'set-ready', ready: true })); });
    return ws;
  });
  const watcher = new WebSocket(`ws://127.0.0.1:${fast.port}/ws`);
  watcher.on('open', () => watcher.send(JSON.stringify({ type: 'hello', room: id })));
  const end = await new Promise<any>((r) => watcher.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.state?.status === 'finished') r(m); }));
  assert.ok(end.state.winner === 0 || end.state.winner === 1);
  watcher.close();
  presses.forEach((ws) => ws.close());
});

test('a 1v1 room waits until both press ready, and the guest can leave to reopen it', async () => {
  const a = await call('/api/import', { method: 'POST', body: { name: 'Dueña', save, ...newAccount() } });
  const b = await call('/api/import', { method: 'POST', body: { name: 'Visita', save, ...newAccount() } });
  const id = (await call('/api/challenges', { method: 'POST', token: a.data.token, body: { visibility: 'private' } })).data.challenge.id;
  await call(`/api/challenges/${id}/accept`, { method: 'POST', token: b.data.token });
  const host = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const frames = [];
  host.on('message', (raw) => frames.push(JSON.parse(String(raw))));
  host.on('open', () => host.send(JSON.stringify({ type: 'hello', room: id, token: a.data.token })));
  const guest = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  await new Promise<any>((r) => guest.on('open', r));
  guest.send(JSON.stringify({ type: 'hello', room: id, token: b.data.token }));
  await new Promise<any>((r) => setTimeout(r, 150));
  host.send(JSON.stringify({ type: 'set-ready', ready: true }));
  await new Promise<any>((r) => setTimeout(r, 150));
  const last = frames.filter((f) => f.type === 'lobby').at(-1);
  assert.deepEqual(last.players.map((p) => [p.name, p.ready]), [['Dueña', true], ['Visita', false]]);
  assert.ok(!frames.some((f) => f.type === 'countdown'));
  guest.send(JSON.stringify({ type: 'leave' }));
  await new Promise<any>((r) => setTimeout(r, 150));
  assert.deepEqual(frames.at(-1), { type: 'reopened', host: true });
  assert.equal((await call(`/api/challenges/${id}`)).data.challenge.status, 'open');
  [host, guest].forEach((ws) => ws.close());
});

test('a 4-player tournament filled with AIs plays every match in order until a champion', async () => {
  const a = await call('/api/import', { method: 'POST', body: { name: 'Campeona', save, ...newAccount() } });
  const b = await call('/api/import', { method: 'POST', body: { name: 'Intrusa', save, ...newAccount() } });
  const T = (await call('/api/tournaments', { method: 'POST', token: a.data.token, body: { size: 4, mode: 'random', visibility: 'private' } })).data.tournament;
  assert.equal(T.status, 'open');
  assert.match(await (await fetch(`${base}/t/${T.id}`)).text(), /<meta property="og:title" content="El torneo de Campeona · faltan 3 jugadores">/);
  assert.equal((await fetch(`${base}/og/t/${T.id}.png`)).headers.get('content-type'), 'image/png');
  assert.equal((await call(`/api/tournaments/${T.id}/ai`, { method: 'POST', body: { level: 'easy' } })).status, 401);
  assert.equal((await call(`/api/tournaments/${T.id}/join`, { method: 'POST', token: b.data.token })).status, 200);
  assert.equal((await call(`/api/tournaments/${T.id}/ai`, { method: 'POST', token: b.data.token, body: { level: 'easy' } })).status, 403);
  assert.equal((await call(`/api/tournaments/${T.id}/ai`, { method: 'POST', token: b.data.token, body: { level: 'godlike' } })).status, 400);
  const filled = (await call(`/api/tournaments/${T.id}/ai`, { method: 'POST', token: a.data.token, body: { level: 'easy', count: 5 } })).data.tournament;
  assert.deepEqual(filled.seats.map((s) => s.ready), [false, false, true, true]);
  assert.ok(filled.seats.slice(2).every((s) => / ai - fácil$/.test(s.name)));
  assert.notEqual(filled.seats[2].name, filled.seats[3].name);
  const refused = async (path: string, init: { method: string; token?: string }) => {
    const reply = await call(path, init);
    return [reply.status, reply.data.error];
  };
  assert.deepEqual(await refused(`/api/tournaments/${T.id}/seats/uno`, { method: 'DELETE', token: a.data.token }), [404, 'No encontrado']);
  assert.deepEqual(await refused(`/api/tournaments/nope/seats/uno`, { method: 'DELETE', token: a.data.token }), [404, 'No encontrado']);
  assert.deepEqual(await refused(`/api/tournaments/${T.id}`, { method: 'PUT', token: a.data.token }), [405, 'Método no permitido']);
  assert.deepEqual(await refused(`/api/tournaments/${T.id}/seats/1`, { method: 'PUT', token: a.data.token }), [405, 'Método no permitido']);
  assert.deepEqual(await refused(`/api/tournaments/${T.id}`, { method: 'PUT' }), [401, 'Primero importa tu equipo.']);
  assert.deepEqual(await refused(`/api/tournaments/nope`, { method: 'PUT', token: a.data.token }), [404, 'Ese torneo no existe.']);
  const kicked = (await call(`/api/tournaments/${T.id}/seats/1`, { method: 'DELETE', token: a.data.token })).data.tournament;
  assert.equal(kicked.seats.length, 3);
  await call(`/api/tournaments/${T.id}/ai`, { method: 'POST', token: a.data.token, body: { level: 'mid' } });
  const feed = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const seen = [];
  const playing = new Set();
  const skips = [];
  const done = new Promise<any>((resolve) => {
    feed.on('message', async (raw) => {
      const m = JSON.parse(String(raw));
      if (m.type !== 'tour') return;
      seen.push(m.tournament);
      const cur = m.tournament.current?.challengeId;
      if (cur && !playing.has(cur)) {
        playing.add(cur);
        const c = (await call(`/api/challenges/${cur}`)).data.challenge;
        if (c.host.id === a.data.me.id || c.guest?.id === a.data.me.id) player(cur, a.data.token);
        else skips.push([cur, await call(`/api/tournaments/${T.id}/skip`, { method: 'POST', token: a.data.token })]);
      }
      if (m.tournament.status === 'finished') resolve(m.tournament);
    });
  });
  await new Promise<any>((r) => feed.on('open', r));
  feed.send(JSON.stringify({ type: 'tour', id: T.id, token: a.data.token }));
  assert.equal((await call(`/api/tournaments/${T.id}/ready`, { method: 'POST', token: a.data.token, body: { ready: true } })).data.tournament.status, 'running');
  const end = await done;
  feed.close();
  assert.equal(end.played, 3);
  assert.equal(end.rounds.length, 2);
  assert.ok(skips.length >= 1, 'a match between two AIs is skipped by the host');
  for (const [skipped, reply] of skips) {
    assert.equal(reply.status, 200);
    assert.ok(reply.data.tournament.rounds.flatMap((r) => r.matches).some((m) => m.challengeId === skipped && m.winner !== null), 'the skipped match already has its winner');
  }
  assert.equal((await call(`/api/tournaments/${T.id}/skip`, { method: 'POST', token: b.data.token })).status, 403);
  assert.equal((await call(`/api/tournaments/${T.id}/skip`, { method: 'POST', token: a.data.token })).status, 409);
  assert.ok(end.rounds[1].matches[0].winner === end.champion);
  assert.ok(end.rounds.flatMap((r) => r.matches).every((m) => m.winner !== null && m.challengeId));
  const mine = (await call('/api/me/challenges', { token: a.data.token })).data;
  assert.ok(!mine.challenges.some((c) => end.rounds.some((r) => r.matches.some((m) => m.challengeId === c.id))));
  assert.ok(!mine.tournaments.some((t) => t.id === T.id), 'a tournament with one person stays out of the history');
  const order = seen.map((t) => t.current?.challengeId).filter(Boolean);
  assert.deepEqual([...new Set(order)], end.rounds.flatMap((r) => r.matches.map((m) => m.challengeId)));
  assert.equal((await call(`/api/tournaments/${T.id}/ai`, { method: 'POST', token: a.data.token, body: { level: 'easy' } })).status, 409);
  assert.equal((await call(`/api/tournaments/${T.id}/ai`, { method: 'POST', token: a.data.token, body: { level: 'godlike' } })).status, 400);
  assert.equal((await call(`/api/tournaments/${T.id}/ai`, { method: 'POST', token: b.data.token, body: { level: 'godlike' } })).status, 400);
});

test('a tournament lobby: anyone reads it, a guest joins and leaves, a wrong method gets a 405 and only the host closes it', async () => {
  const [host, guest] = await Promise.all(['Organizadora', 'Invitada'].map((name, i) => call('/api/import', { method: 'POST', body: { name, save, ...newAccount() }, ip: `10.9.3.${i + 1}` })));
  const { id } = (await call('/api/tournaments', { method: 'POST', token: host.data.token, body: { size: 4, mode: 'random', visibility: 'private' } })).data.tournament;
  const seatNames = async () => {
    const reply = await call(`/api/tournaments/${id}`);
    assert.equal(reply.status, 200);
    return reply.data.tournament.seats.map((seat: { name: string }) => seat.name);
  };
  assert.deepEqual(await seatNames(), ['Organizadora']);
  assert.equal((await call('/api/tournaments/nadie')).status, 404);

  assert.equal((await call(`/api/tournaments/${id}/join`, { method: 'POST', token: guest.data.token })).status, 200);
  assert.deepEqual(await seatNames(), ['Organizadora', 'Invitada']);
  const left = await call(`/api/tournaments/${id}/leave`, { method: 'POST', token: guest.data.token });
  assert.equal(left.status, 200);
  assert.deepEqual(left.data.tournament.seats.map((seat: { name: string }) => seat.name), ['Organizadora']);
  assert.deepEqual(await seatNames(), ['Organizadora']);
  assert.equal((await call(`/api/tournaments/${id}/leave`, { method: 'POST', token: guest.data.token })).status, 409);

  const wrongMethod = async (path: string) => {
    const reply = await call(path, { token: guest.data.token });
    return [reply.status, reply.data.error];
  };
  assert.deepEqual(await wrongMethod(`/api/tournaments/${id}/join`), [405, 'Método no permitido']);
  assert.deepEqual(await wrongMethod(`/api/tournaments/${id}/leave`), [405, 'Método no permitido']);
  assert.deepEqual(await wrongMethod(`/api/tournaments/${id}/ready`), [405, 'Método no permitido']);
  assert.deepEqual(await wrongMethod(`/api/tournaments/${id}/ai`), [405, 'Método no permitido']);
  assert.deepEqual(await wrongMethod(`/api/tournaments/${id}/skip`), [405, 'Método no permitido']);

  assert.equal((await call(`/api/tournaments/${id}`, { method: 'DELETE', token: guest.data.token })).status, 403);
  const closed = await call(`/api/tournaments/${id}`, { method: 'DELETE', token: host.data.token });
  assert.equal(closed.status, 200);
  assert.equal(closed.data.tournament.status, 'cancelled');
  assert.equal((await call(`/api/tournaments/${id}`)).data.tournament.status, 'cancelled');
});

test('public rooms are listed and a matching search joins them; private ones stay hidden', async () => {
  const a = await call('/api/import', { method: 'POST', body: { name: 'Anfitrión', save, ...newAccount() } });
  const b = await call('/api/import', { method: 'POST', body: { name: 'Buscador', save, ...newAccount() } });
  const body = { mode: 'random' };
  const priv = (await call('/api/challenges', { method: 'POST', token: a.data.token, body: { ...body, visibility: 'private' } })).data.challenge;
  assert.equal(priv.visibility, 'private');
  const pub = (await call('/api/challenges', { method: 'POST', token: a.data.token, body })).data.challenge;
  assert.equal(pub.visibility, 'public');
  assert.equal((await call('/api/challenges', { method: 'POST', token: a.data.token, body })).data.challenge.id, pub.id);
  const listed = (await call('/api/rooms', { token: b.data.token })).data.rooms;
  assert.ok(listed.some((r) => r.id === pub.id && !r.mine && r.host.name === 'Anfitrión'));
  assert.ok(!listed.some((r) => r.id === priv.id));
  const lobby = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const frames = [];
  const next = () => new Promise<any>((r) => lobby.once('message', (raw) => r(JSON.parse(String(raw)))));
  lobby.on('message', (raw) => frames.push(JSON.parse(String(raw))));
  await new Promise<any>((r) => lobby.on('open', r));
  const firstList = next();
  lobby.send(JSON.stringify({ type: 'lobby', token: b.data.token }));
  assert.ok((await firstList).rooms.some((r) => r.id === pub.id));
  const emptied = next();
  const found = await call('/api/challenges', { method: 'POST', token: b.data.token, body });
  assert.equal(found.data.joined, true);
  assert.equal(found.data.challenge.id, pub.id);
  assert.equal(found.data.challenge.status, 'active');
  assert.ok(!(await call('/api/rooms')).data.rooms.some((r) => r.id === pub.id));
  assert.ok(!(await emptied).rooms.some((r) => r.id === pub.id));
  lobby.close();
  const late = await call(`/api/challenges/${pub.id}/accept`, { method: 'POST', token: (await call('/api/import', { method: 'POST', body: { name: 'Tardío', save, ...newAccount() } })).data.token });
  assert.equal(late.status, 409);
  assert.match(late.data.error, /Llegaste tarde/);
  await call(`/api/challenges/${priv.id}`, { method: 'DELETE', token: a.data.token });
  const page1 = (await call('/api/me/challenges?offset=0&limit=1', { token: a.data.token })).data;
  const page2 = (await call('/api/me/challenges?offset=1&limit=1', { token: a.data.token })).data;
  assert.equal(page1.challenges.length, 1);
  assert.equal(page1.hasMore, true);
  assert.equal(page2.hasMore, false);
  assert.notEqual(page1.challenges[0].id, page2.challenges[0].id);
});

test('the shop sells, equips and guards what is still locked', async () => {
  const { token } = (await call('/api/import', { method: 'POST', body: { name: 'Clienta', save, ...newAccount() }, ip: '10.9.0.3' })).data;
  const shop = await call('/api/shop', { token });
  assert.equal(shop.status, 200);
  assert.equal(shop.data.shop.items.find((item: any) => item.id === 'window:sapphire').owned, false);
  const lockOf = (id: string) => {
    const { available, requiresName } = shop.data.shop.items.find((item: any) => item.id === id);
    return [available, requiresName];
  };
  assert.deepEqual(lockOf('trainer:iris__sapphire'), [false, 'Iris']);
  assert.deepEqual(lockOf('trainer:mysterious_sisters__magenta'), [false, 'Hermanas misteriosas'], 'a class trainer goes by its Spanish title');
  const achievements = await call('/api/me/achievements', { token });
  assert.equal(achievements.status, 200);
  assert.ok(achievements.data.sprites.some((sprite: any) => sprite.key === 'iris' && !sprite.unlocked));

  const rejected = async (path: string, method: string, body: unknown) => {
    const { status, data } = await call(path, { method, token, body });
    return [status, data];
  };
  assert.deepEqual(await rejected('/api/shop/buy', 'POST', { item: 'ball:nope' }), [404, { error: 'Ese artículo no existe.' }]);
  assert.deepEqual(await rejected('/api/shop/buy', 'POST', { item: 'trainer:iris__sapphire' }), [403, { error: 'Primero desbloquea al entrenador original.' }]);
  assert.deepEqual(await rejected('/api/me/equip', 'PUT', { kind: 'window', key: 'sapphire' }), [403, { error: 'Primero cómpralo en tu perfil.' }]);
  assert.deepEqual(await rejected('/api/me/look', 'PUT', { avatar: 'iris' }), [403, { error: 'Todavía no desbloqueas a ese entrenador.' }]);

  const bought = await call('/api/shop/buy', { method: 'POST', token, body: { item: 'window:sapphire' } });
  assert.equal(bought.status, 200);
  assert.ok(bought.data.shop.owned.includes('window:sapphire'));
  assert.equal((await call('/api/me/equip', { method: 'PUT', token, body: { kind: 'window', key: 'sapphire' } })).status, 200);
  assert.equal((await call('/api/me', { token })).data.me.shop.equipped.window, 'sapphire');
});

test('the shredder turns a repeated Pokémon into tokens once', async () => {
  const withRepeat = JSON.parse(save);
  const venusaur = withRepeat.state.dex.find((seen: { finalID: number }) => seen.finalID === 3);
  venusaur.caughtAt = '2024-01-01T00:00:00Z';
  withRepeat.state.dex.push({ ...venusaur, id: '22222222-2222-3333-4444-555555555555', caughtAt: '2099-01-01T00:00:00Z' });
  const { token } = (await call('/api/import', { method: 'POST', body: { name: 'Recicla', save: JSON.stringify(withRepeat), ...newAccount() }, ip: '10.9.0.4' })).data;
  const before = await call('/api/me/recycling', { token });
  assert.equal(before.status, 200);
  const [duplicate] = before.data.recycling.duplicates;
  assert.equal(duplicate.id, '22222222-2222-3333-4444-555555555555');

  const shredded = await call('/api/me/recycling', { method: 'POST', token, body: { entry: duplicate.id } });
  assert.equal(shredded.status, 200);
  assert.equal(shredded.data.tokens, duplicate.tokens);
  assert.ok(!shredded.data.recycling.duplicates.some((left: any) => left.id === duplicate.id));

  const again = await call('/api/me/recycling', { method: 'POST', token, body: { entry: duplicate.id } });
  assert.deepEqual([again.status, again.data], [409, { error: 'Ese Pokémon ya pasó por la trituradora.' }]);
  const unknown = await call('/api/me/recycling', { method: 'POST', token, body: { entry: 'nope' } });
  assert.deepEqual([unknown.status, unknown.data], [404, { error: 'Ese Pokémon no está entre tus repetidos.' }]);
});

test('bad uploads get a clear error', async () => {
  const r = await call('/api/import', { method: 'POST', body: { name: 'X', save: '{"hello":1}' } });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /colección/);
  const notJson = await fetch(`${base}/api/import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  assert.deepEqual([notJson.status, await notJson.json()], [400, { error: 'JSON inválido' }]);
  const huge = await call('/api/import', { method: 'POST', body: { name: 'X', save: 'x'.repeat(10 * 1024 * 1024), ...newAccount() } });
  assert.deepEqual([huge.status, huge.data], [413, { error: 'El archivo es demasiado grande (máx. 9 MB).' }]);
  const traversal = await fetch(`${base}/..%2fserver%2findex.js`);
  assert.equal(traversal.status, 404);
});

test('the same account plays from two devices with its trainer name and password', async () => {
  const ip = '10.9.0.7';
  const created = await call('/api/import', { method: 'POST', body: { name: 'Viajera', save, password: 'dos-equipos' }, ip });
  assert.equal(created.status, 200);
  assert.equal(created.data.me.hasPassword, true);
  const taken = await call('/api/import', { method: 'POST', body: { name: ' VIAJERA ', save, password: 'otra-clave' }, ip });
  assert.deepEqual([taken.status, taken.data.error], [409, 'Ya hay un entrenador que se llama VIAJERA, elige otro nombre.']);
  const noPassword = await call('/api/import', { method: 'POST', body: { name: 'Apurada', save }, ip });
  assert.equal(noPassword.status, 400);

  const wrong = await call('/api/login', { method: 'POST', body: { name: 'Viajera', password: 'no-es-esta' }, ip });
  const nobody = await call('/api/login', { method: 'POST', body: { name: 'Nadie', password: 'no-es-esta' }, ip });
  assert.deepEqual([wrong.status, wrong.data.error], [401, 'Nombre o contraseña incorrectos.']);
  assert.deepEqual(nobody.data, wrong.data, 'a missing trainer and a wrong password look the same');
  const laptop = await call('/api/login', { method: 'POST', body: { name: ' viajera ', password: 'dos-equipos' }, ip });
  assert.equal(laptop.status, 200);
  assert.notEqual(laptop.data.token, created.data.token);
  assert.equal(laptop.data.me.id, created.data.me.id);
  assert.equal((await call('/api/me', { token: created.data.token })).status, 200, 'the first device stays logged in');

  const other = await call('/api/import', { method: 'POST', body: { name: 'Otra', save, password: 'otra-clave' }, ip });
  const clash = await call('/api/me', { method: 'PUT', token: other.data.token, body: { name: 'viajera' } });
  assert.equal(clash.status, 409, 'a name already in use cannot be taken by renaming');
  assert.equal((await call('/api/me', { method: 'PUT', token: laptop.data.token, body: { name: 'Viajera Frecuente' } })).status, 200);

  const badChange = await call('/api/me/password', { method: 'PUT', token: laptop.data.token, body: { password: 'tres-equipos', currentPassword: 'no-es-esta' } });
  assert.equal(badChange.status, 403);
  assert.equal((await call('/api/me/password', { method: 'PUT', token: laptop.data.token, body: { password: 'tres-equipos', currentPassword: 'dos-equipos' } })).status, 200);

  assert.equal((await call('/api/logout', { method: 'POST', token: laptop.data.token })).status, 204);
  assert.equal((await call('/api/me', { token: laptop.data.token })).status, 401);
  assert.equal((await call('/api/me', { token: created.data.token })).status, 200, 'logging out closes only that device');
  assert.equal((await call('/api/login', { method: 'POST', body: { name: 'viajera frecuente', password: 'tres-equipos' }, ip })).status, 200, 'the new name is the new login');
});

test('a trainer links GitHub from the profile and signs in with it on another device', async () => {
  const ip = '10.9.0.77';
  assert.deepEqual((await call('/api/auth/github')).data, { clientId: FAKE_GITHUB_CLIENT_ID });
  const callbackPage = await fetch(`${base}/auth/github/callback?code=x&state=y`);
  assert.deepEqual([callbackPage.status, callbackPage.headers.get('content-type')?.split(';')[0]], [200, 'text/html'], 'GitHub comes back to the app page');
  const created = await call('/api/import', { method: 'POST', body: { name: 'Gata', save, ...newAccount() }, ip });
  const phone = created.data.token;
  assert.equal(created.data.me.github, null);
  const linked = await call('/api/me/github', { method: 'PUT', token: phone, body: githubGrant('gata') });
  assert.equal(linked.status, 200);
  assert.equal(linked.data.me.github, 'gata');
  const exchange = githubExchanges.at(-1)!;
  assert.deepEqual([exchange.get('client_id'), exchange.get('code_verifier'), exchange.get('redirect_uri')], [FAKE_GITHUB_CLIENT_ID, githubGrant('gata').codeVerifier, `${base}/auth/github/callback`]);

  const laptop = await call('/api/login/github', { method: 'POST', body: githubGrant('gata'), ip });
  assert.equal(laptop.status, 200);
  assert.equal(laptop.data.me.id, created.data.me.id);
  assert.notEqual(laptop.data.token, phone, 'each device gets its own session');
  assert.equal((await call('/api/me', { token: phone })).status, 200);

  const other = await call('/api/import', { method: 'POST', body: { name: 'Otro Gato', save, ...newAccount() }, ip });
  const taken = await call('/api/me/github', { method: 'PUT', token: other.data.token, body: githubGrant('gata') });
  assert.equal(taken.status, 409);
  assert.match(taken.data.error, /Gata/);

  const stranger = await call('/api/login/github', { method: 'POST', body: githubGrant('nadie'), ip });
  assert.deepEqual([stranger.status, stranger.data.error], [401, 'Ese GitHub no está vinculado a ningún entrenador.']);
  const refused = await call('/api/login/github', { method: 'POST', body: githubGrant('expired'), ip });
  assert.deepEqual([refused.status, refused.data.error], [400, 'GitHub no confirmó tu cuenta. Vuelve a intentarlo.']);
  assert.equal((await call('/api/login/github', { method: 'POST', body: { code: 'gata' }, ip })).status, 400);
  assert.equal((await call('/api/me/github', { method: 'PUT', body: githubGrant('gata') })).status, 401);

  const unlinked = await call('/api/me/github', { method: 'DELETE', token: laptop.data.token });
  assert.equal(unlinked.data.me.github, null);
  assert.equal((await call('/api/login/github', { method: 'POST', body: githubGrant('gata'), ip })).status, 401);
  assert.equal((await call('/api/me/github', { method: 'PUT', token: other.data.token, body: githubGrant('gata') })).data.me.github, 'gata', 'once unlinked, another trainer may take it');
  const replaced = await call('/api/me/github', { method: 'PUT', token: other.data.token, body: githubGrant('nadie') });
  assert.deepEqual([replaced.status, replaced.data.error], [409, 'Ya tienes vinculado GitHub @gata. Desvincúlalo primero para vincular otro.']);
});

test('a trainer whose GitHub contributed code to the game is a contributor in the profile, the search and the leaderboard', { skip: !CONTRIBUTOR ? 'corre npm run contributors para bajar la lista' : false }, async () => {
  const created = await call('/api/import', { method: 'POST', body: { name: 'Colaboradora', save, ...newAccount() }, ip: '10.9.0.79' });
  assert.equal(created.data.me.contributor, false);
  const linked = await call('/api/me/github', { method: 'PUT', token: created.data.token, body: githubGrant('colaboradora') });
  assert.equal(linked.data.me.contributor, true);
  const id = created.data.me.id;
  assert.equal((await call(`/api/stats/trainers/${id}`)).data.trainer.contributor, true);
  assert.equal((await call('/api/stats/trainers')).data.trainers.find((row) => row.id === id).contributor, true);
  assert.equal((await call('/api/leaderboard')).data.trainers.find((row) => row.id === id).contributor, true);
});

test('the Mac uploads the save on its own with the trainer name and password, or with the session it opened through GitHub', async () => {
  const ip = '10.9.0.8';
  const created = await call('/api/import', { method: 'POST', body: { name: 'Ñandú Sync', save, password: 'clave:con:dos-puntos' }, ip });
  const sync = (authorization?: string) => fetch(`${base}/api/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(authorization ? { Authorization: authorization } : {}) }, body: save });
  const basic = (text: string) => `Basic ${Buffer.from(text, 'utf8').toString('base64')}`;

  const ok = await sync(basic('ñandú sync:clave:con:dos-puntos'));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { rosterSize: created.data.me.rosterSize, shinies: created.data.me.shinies, totalTokens: created.data.me.totalTokens });
  assert.equal((await sync(basic('Ñandú Sync:otra-clave'))).status, 401);
  assert.equal((await sync()).status, 401);
  assert.equal((await sync('Bearer tokenQueNadieAbrioNunca1234')).status, 401);

  await call('/api/me/github', { method: 'PUT', token: created.data.token, body: githubGrant('sincronizadora') });
  const mac = await call('/api/login/github', { method: 'POST', body: githubGrant('sincronizadora'), ip });
  assert.equal((await sync(`Bearer ${mac.data.token}`)).status, 200);
  await call('/api/logout', { method: 'POST', token: mac.data.token });
  assert.equal((await sync(`Bearer ${mac.data.token}`)).status, 401, 'a closed session stops uploading');
  assert.equal((await call('/api/me', { token: created.data.token })).status, 200);
});

test('requests with the wrong shape get a 400 before reaching the domain', async () => {
  const { token } = (await call('/api/import', { method: 'POST', body: { name: 'Dora', save, ...newAccount() } })).data;
  const bad = await call('/api/challenges', { method: 'POST', token, body: { mode: 'chaos' } });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /^mode: /);
  const noFile = await call('/api/import', { method: 'POST', body: { name: 'Dora' } });
  assert.equal(noFile.status, 400);
  assert.equal(noFile.data.error, 'Falta el archivo.');
  assert.equal((await call('/api/challenges', { method: 'POST', body: { mode: 'chaos' } })).status, 401);
  const unknownAi = await call('/api/challenges', { method: 'POST', token, body: { ai: 'godlike' } });
  assert.equal(unknownAi.status, 400);
  assert.equal(unknownAi.data.error, 'Esa dificultad no está disponible.');
});

test('malformed socket frames are dropped or answered like a wrong value, and the socket stays usable', async () => {
  const { token } = (await call('/api/import', { method: 'POST', body: { name: 'Ruido', save, ...newAccount() } })).data;
  const room = (await call('/api/challenges', { method: 'POST', token, body: { ai: 'easy' } })).data.challenge.id;
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const frames: any[] = [];
  ws.on('message', (raw) => frames.push(JSON.parse(String(raw))));
  await new Promise((r) => ws.once('open', r));
  const next = async () => {
    for (let i = 0; i < 50 && !frames.length; i++) await new Promise((r) => setTimeout(r, 20));
    return frames.shift();
  };
  for (const frame of ['not json', '[]', JSON.stringify({ type: 'nope' }), JSON.stringify({ type: 'act', action: 'x' })]) ws.send(frame);
  ws.send(JSON.stringify({ type: 'hello', room: 42 }));
  assert.deepEqual(await next(), { type: 'error', error: 'Ese desafío no existe.' });
  ws.send(JSON.stringify({ type: 'hello', room, token }));
  assert.equal((await next()).you, 0);
  ws.close();
  assert.equal((await fetch(`${base}/healthz`)).status, 200);
});

test('a trainer runs a radio station: only they edit its queue, and every listener hears each change', async () => {
  const dj = (await call('/api/import', { method: 'POST', body: { name: 'DJ Ana', save, ...newAccount() }, ip: '10.9.0.5' })).data;
  const other = (await call('/api/import', { method: 'POST', body: { name: 'Otro', save, ...newAccount() }, ip: '10.9.0.6' })).data;
  const ownerId = dj.me.id;
  assert.equal((await call('/api/radio/station', { method: 'PUT', body: { name: 'Radio Kanto' } })).status, 401);
  assert.equal((await call('/api/radio/station', { method: 'PUT', token: dj.token, body: { name: '   ' } })).status, 400);
  const opened = await call('/api/radio/station', { method: 'PUT', token: dj.token, body: { name: '  Radio Kanto ' } });
  assert.equal(opened.status, 200);
  assert.deepEqual(opened.data.station, { ownerId, ownerName: 'DJ Ana', name: 'Radio Kanto', nowPlaying: null, queue: [], listeners: 0 });
  const skipEmpty = await call('/api/radio/station/skip', { method: 'POST', token: dj.token });
  assert.equal(skipEmpty.status, 409);
  assert.match(skipEmpty.data.error, /cola/);

  const listener = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const frames: any[] = [];
  listener.on('message', (raw) => frames.push(JSON.parse(String(raw))));
  await new Promise((r) => listener.once('open', r));
  const nextFrame = async () => {
    for (let i = 0; i < 100 && !frames.length; i++) await new Promise((r) => setTimeout(r, 20));
    return frames.shift();
  };
  listener.send(JSON.stringify({ type: 'radio', station: 'nobody' }));
  assert.deepEqual({ ...(await nextFrame()), now: 0 }, { type: 'radio', stationId: 'nobody', station: null, now: 0 });
  listener.send(JSON.stringify({ type: 'radio', station: ownerId }));
  const tuned = await nextFrame();
  assert.equal(tuned.stationId, ownerId);
  assert.equal(tuned.station.name, 'Radio Kanto');
  assert.equal(tuned.station.listeners, 1);
  assert.ok(Math.abs(tuned.now - Date.now()) < 5000, 'the frame carries the server clock');

  const queued = await call('/api/radio/station/queue', { method: 'PUT', token: dj.token, body: { queue: ['battle_kanto_gym', 'title'], playing: null } });
  assert.equal(queued.status, 200);
  const playing = (await nextFrame()).station;
  assert.deepEqual(playing, queued.data.station);
  assert.equal(playing.nowPlaying.track, 'battle_kanto_gym');
  assert.equal(playing.nowPlaying.endsAt - playing.nowPlaying.startedAt, 58253, 'it plays once through, as long as the mp3 lasts');
  assert.deepEqual(playing.queue, ['title']);
  assert.equal((await call('/api/radio/station/queue', { method: 'PUT', token: dj.token, body: { queue: ['not_a_song'], playing: null } })).status, 400);
  const notTheirs = await call('/api/radio/station/queue', { method: 'PUT', token: other.token, body: { queue: ['title'], playing: null } });
  assert.deepEqual([notTheirs.status, notTheirs.data.error], [404, 'No tienes una estación abierta.']);

  const skipped = await call('/api/radio/station/skip', { method: 'POST', token: dj.token });
  assert.equal(skipped.data.station.nowPlaying.track, 'title');
  assert.deepEqual((await nextFrame()).station.queue, []);
  const stale = await call('/api/radio/station/queue', { method: 'PUT', token: dj.token, body: { queue: ['battle_kanto_gym', 'title'], playing: playing.nowPlaying.startedAt } });
  assert.equal(stale.status, 409, 'a queue edited while an older song was on air is refused');
  assert.match(stale.data.error, /cambió de canción/);
  const listed = (await call('/api/radio/stations')).data.stations.find((station) => station.ownerId === ownerId);
  assert.deepEqual(listed, skipped.data.station);
  assert.deepEqual((await call(`/api/radio/stations/${ownerId}`)).data.station, listed);
  assert.equal((await call('/api/radio/stations/nobody')).status, 404);

  assert.equal((await call('/api/radio/station', { method: 'PUT', token: dj.token, body: { name: 'Radio Johto' } })).data.station.name, 'Radio Johto');
  assert.equal((await nextFrame()).station.name, 'Radio Johto');
  assert.equal((await call('/api/radio/station', { method: 'DELETE', token: other.token })).status, 200, 'closing a station you never opened changes nothing');
  assert.equal((await call('/api/radio/station', { method: 'DELETE', token: dj.token })).status, 200);
  assert.deepEqual({ ...(await nextFrame()), now: 0 }, { type: 'radio', stationId: ownerId, station: null, now: 0 }, 'listeners hear which station closed');
  assert.equal((await call(`/api/radio/stations/${ownerId}`)).status, 404);
  listener.close();
});

test('everything survives a restart: sessions, collections, results, tournaments and radio stations live in SQLite', async () => {
  const a = await call('/api/import', { method: 'POST', body: { name: 'Memoria', save, ...newAccount() } });
  const token = a.data.token;
  const uid = a.data.me.roster[0].uid;
  await call('/api/me', { method: 'PUT', token, body: { nickname: { id: uid, name: 'Chispa' } } });
  await call('/api/radio/station', { method: 'PUT', token, body: { name: 'Radio Memoria' } });
  await call('/api/me/github', { method: 'PUT', token, body: githubGrant('memoria') });
  await call('/api/radio/station/queue', { method: 'PUT', token, body: { queue: ['battle_rocket_boss', 'title', 'town'], playing: null } });
  const live = (await call('/api/challenges', { method: 'POST', token, body: { ai: 'easy' } })).data.challenge;
  assert.equal(live.status, 'active');

  const snapshot = async () => {
    const stats = (await call('/api/stats')).data;
    delete stats.live;
    stats.totals.activeNow = stats.totals.activeToday = 0;
    const station = (await call(`/api/radio/stations/${a.data.me.id}`)).data;
    return { me: (await call('/api/me', { token })).data, leaderboard: (await call('/api/leaderboard')).data, stats, station };
  };
  const before = await snapshot();
  await app.stop();
  await app.start();
  const afterRestart = await snapshot();

  assert.deepEqual(afterRestart, before);
  assert.equal(afterRestart.me.me.roster.find((m) => m.uid === uid).nickname, 'Chispa');
  assert.equal(afterRestart.me.me.github, 'memoria');
  assert.equal((await call('/api/login/github', { method: 'POST', body: githubGrant('memoria'), ip: '10.9.0.78' })).data.me.id, a.data.me.id, 'the GitHub link lives in SQLite');
  assert.deepEqual(afterRestart.station.station.queue, ['title', 'town'], 'a radio station and its queue live in SQLite');
  assert.equal((await call(`/api/challenges/${live.id}`)).data.challenge.status, 'abandoned');
  assert.ok(before.stats.tournaments.totals.tournaments >= 0);
});
