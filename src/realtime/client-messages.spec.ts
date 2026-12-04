import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseClientMessage } from './client-messages.js';

const parse = (frame: unknown) => parseClientMessage(typeof frame === 'string' ? frame : JSON.stringify(frame));

test('a well-formed frame is routed by its type, with typed fields', () => {
  assert.deepEqual(parse({ type: 'hello', room: 'abc123', token: 'tok' }), { event: 'hello', data: { type: 'hello', room: 'abc123', token: 'tok' } });
  assert.deepEqual(parse({ type: 'act', action: { type: 'switch', to: 2 } })?.data, { type: 'act', action: { type: 'switch', to: 2 } });
  assert.deepEqual(parse({ type: 'pick', picks: [0, 2, 1] })?.data, { type: 'pick', picks: [0, 2, 1] });
  assert.deepEqual(parse({ type: 'leave', extra: 1 })?.data, { type: 'leave' });
});

test('frames that are not a known message are dropped', () => {
  for (const frame of ['not json', '42', 'null', '[]', { type: 'nope' }, { type: 7 }, { room: 'abc' }]) assert.equal(parse(frame), undefined, JSON.stringify(frame));
});

test('a malformed field reads as the value its use case already turns down', () => {
  assert.deepEqual(parse({ type: 'hello', room: 42 })?.data, { type: 'hello', room: '' });
  assert.deepEqual(parse({ type: 'pick', picks: 'all' })?.data, { type: 'pick', picks: [] });
  assert.deepEqual(parse({ type: 'act', action: { type: 'move', move: 'x' } })?.data, { type: 'act', action: null });
  assert.deepEqual(parse({ type: 'act', action: { type: 'move', move: 0, target: 'self' } })?.data, { type: 'act', action: { type: 'move', move: 0, target: 'self' } });
  assert.deepEqual(parse({ type: 'act', action: { type: 'move', move: 0, target: 'ally' } })?.data, { type: 'act', action: { type: 'move', move: 0, target: undefined } });
  assert.deepEqual(parse({ type: 'chat', text: { html: 1 } })?.data, { type: 'chat', text: '' });
  assert.equal((parse({ type: 'lobby', token: null })?.data as { token?: string }).token, undefined);
  assert.deepEqual(parse({ type: 'radio', station: { id: 'x' } })?.data, { type: 'radio', station: null });
  assert.deepEqual(parse({ type: 'radio' })?.data, { type: 'radio', station: null });
});

test('an order for two slots carries one action per slot, each move with an optional aim', () => {
  assert.deepEqual(parse({ type: 'act', actions: [{ type: 'move', move: 1, aim: { side: 1, slot: 0 } }, { type: 'switch', to: 3 }] })?.data, {
    type: 'act',
    action: null,
    actions: [{ type: 'move', move: 1, aim: { side: 1, slot: 0 } }, { type: 'switch', to: 3 }],
  });
  assert.deepEqual(parse({ type: 'act', actions: [{ type: 'move', move: 0, aim: 'left' }, 7] })?.data, { type: 'act', action: null, actions: [{ type: 'move', move: 0, aim: undefined }, null] });
  assert.deepEqual(parse({ type: 'act', actions: [null, null, null] })?.data, { type: 'act', action: null, actions: undefined });
});

test('the radio tunes in to a station by its owner, or out with null', () => {
  assert.deepEqual(parse({ type: 'radio', station: 'abc123' })?.data, { type: 'radio', station: 'abc123' });
  assert.deepEqual(parse({ type: 'radio', station: null })?.data, { type: 'radio', station: null });
});

test('the ready check reads anything but false as ready', () => {
  assert.deepEqual(parse({ type: 'set-ready', ready: false })?.data, { type: 'set-ready', ready: false });
  assert.deepEqual(parse({ type: 'set-ready' })?.data, { type: 'set-ready', ready: true });
  assert.deepEqual(parse({ type: 'set-ready', ready: 'no' })?.data, { type: 'set-ready', ready: true });
});

test('the queue messages name a party, search, stop or pick an AI level, and a malformed id or level reads as empty', () => {
  assert.deepEqual(parse({ type: 'party', id: 'pty123', token: 'tok' })?.data, { type: 'party', id: 'pty123', token: 'tok' });
  assert.deepEqual(parse({ type: 'party', id: 9 })?.data, { type: 'party', id: '' });
  assert.deepEqual(parse({ type: 'party-search', extra: true })?.data, { type: 'party-search' });
  assert.deepEqual(parse({ type: 'party-stop' })?.data, { type: 'party-stop' });
  assert.deepEqual(parse({ type: 'party-leave' })?.data, { type: 'party-leave' });
  assert.deepEqual(parse({ type: 'party-ai', level: 'hard' })?.data, { type: 'party-ai', level: 'hard' });
  assert.deepEqual(parse({ type: 'party-ai', level: ['hard'] })?.data, { type: 'party-ai', level: '' });
});
