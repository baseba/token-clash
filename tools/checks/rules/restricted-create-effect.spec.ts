import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, keysOf } from '../testing/program.js';
import { restrictedCreateEffect } from './restricted-create-effect.js';

const SOLID = [
  'declare function createSignal<T>(value: T): [() => T, (next: T) => void];',
  'declare function createEffect<T>(compute: () => T, effect: ((value: T) => void | (() => void)) | { effect: (value: T) => void; error?: (cause: unknown) => void }): void;',
  'declare function untrack<T>(read: () => T): T;',
  'declare function runWithOwner<T>(owner: unknown, run: () => T): T;',
  'declare function setTimeout(run: () => void, ms?: number): number;',
  'declare function clearTimeout(handle: number): void;',
  'declare const button: { addEventListener(type: string, listener: () => void): void };',
  'declare const canvas: { width: number; draw(value: number): void };',
  '',
].join('\n');

const keys = (code: string) => keysOf(restrictedCreateEffect, `${SOLID}${code}`, 'web/Page.tsx');

test('a signal setter called synchronously in an effect is hidden derived state', () => {
  const code = 'export function Page(props: { query: string }) {\n  const [query, setQuery] = createSignal(\'\');\n  createEffect(() => props.query, (next) => {\n    setQuery(next.trim());\n  });\n  return query;\n}';
  const [diagnostic, ...rest] = diagnose(restrictedCreateEffect, `${SOLID}${code}`, 'web/Page.tsx');
  assert.deepEqual(rest, []);
  assert.equal(diagnostic.key, 'web/Page.tsx::Page::writes(setQuery)');
  assert.equal(diagnostic.line, 11);
  assert.match(diagnostic.message, /`createEffect` calls the signal setter `setQuery` synchronously, which hides derived state: derive the value with `createMemo`/);
});

test('a write in the compute function counts too', () => {
  assert.deepEqual(keys('export function Page() { const [count, setCount] = createSignal(0); createEffect(() => setCount(1), () => undefined); return count; }'), ['web/Page.tsx::Page::writes(setCount)']);
});

test('writes deferred to an event listener, a timer, a promise or the cleanup are not synchronous', () => {
  const code = [
    'export function Page() {',
    '  const [open, setOpen] = createSignal(false);',
    '  createEffect(() => open(), () => {',
    '    button.addEventListener("click", () => setOpen(true));',
    '    const timer = setTimeout(() => setOpen(false), 100);',
    '    Promise.resolve(1).then(() => setOpen(true));',
    '    return () => { clearTimeout(timer); setOpen(false); };',
    '  });',
    '  return open;',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('a setter reached through a local helper is reported with the path to it', () => {
  const code = 'export function Page() {\n  const [shown, setShown] = createSignal(0);\n  const finish = () => setShown(10);\n  function reset() { finish(); }\n  createEffect(() => shown(), () => reset());\n  return shown;\n}';
  const [diagnostic] = diagnose(restrictedCreateEffect, `${SOLID}${code}`, 'web/Page.tsx');
  assert.equal(diagnostic.key, 'web/Page.tsx::Page::writes(setShown)');
  assert.match(diagnostic.message, /`setShown` synchronously through `reset` → `finish`/);
});

test('a helper only handed to a deferred callback is not followed', () => {
  const code = 'export function Page() { const [shown, setShown] = createSignal(0); const finish = () => setShown(10); createEffect(() => shown(), () => { button.addEventListener("click", finish); setTimeout(finish, 50); }); return shown; }';
  assert.deepEqual(keys(code), []);
});

test('callbacks run on the spot by array methods, untrack and an immediately invoked function are synchronous', () => {
  const code = [
    'export function Page(props: { ids: number[] }) {',
    '  const [last, setLast] = createSignal(0);',
    '  const [total, setTotal] = createSignal(0);',
    '  const [ready, setReady] = createSignal(false);',
    '  const [seen, setSeen] = createSignal(0);',
    '  createEffect(() => props.ids, (ids) => {',
    '    ids.forEach((id) => setLast(id));',
    '    untrack(() => setTotal(ids.length));',
    '    (() => setReady(true))();',
    '    ids.forEach(setSeen);',
    '  });',
    '  return [last, total, ready, seen];',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setLast)', 'web/Page.tsx::Page::writes(setTotal)', 'web/Page.tsx::Page::writes(setReady)', 'web/Page.tsx::Page::writes(setSeen)']);
});

test('an async function writes synchronously until the first await it always reaches', () => {
  const code = [
    'export function Page() {',
    '  const [glowing, setGlowing] = createSignal(false);',
    '  const [done, setDone] = createSignal(false);',
    '  const [value, setValue] = createSignal(0);',
    '  const [late, setLate] = createSignal(0);',
    '  createEffect(() => undefined as number | undefined, () => {',
    '    void (async () => {',
    '      if (glowing()) { setGlowing(true); await Promise.resolve(); }',
    '      setDone(true);',
    '      setValue(await Promise.resolve(1));',
    '      setLate(2);',
    '    })();',
    '  });',
    '  return [glowing, done, value, late];',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setGlowing)', 'web/Page.tsx::Page::writes(setDone)']);
});

test('an await in a branch, a loop body or a short circuit does not end the synchronous part', () => {
  const code = [
    'export function Page(props: { ids: number[] }) {',
    '  const [data, setData] = createSignal(0);',
    '  createEffect(() => props.ids, async (ids) => {',
    '    for (const id of ids) await Promise.resolve(id);',
    '    if (ids.length > 0) await Promise.resolve();',
    '    const ready = ids.length > 0 && (await Promise.resolve(true));',
    '    setData(ready ? 1 : 0);',
    '  });',
    '  return data;',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setData)']);
});

test('an await suspends the writes that follow it in its own branch or loop body', () => {
  const code = [
    'declare function fetchItem(id: number): Promise<number>;',
    'export function Page(props: { id: number; stream?: AsyncIterable<number> }) {',
    '  const [data, setData] = createSignal(0);',
    '  const [chunk, setChunk] = createSignal(0);',
    '  const [failed, setFailed] = createSignal(false);',
    '  createEffect(() => props.id, async (id) => {',
    '    if (id > 0) { const found = await fetchItem(id); setData(found); }',
    '    for (const next of [id]) { await fetchItem(next); setData(next); }',
    '    switch (id) { case 1: { await fetchItem(id); setData(1); break; } default: break; }',
    '    switch (await fetchItem(id)) { case 1: setData(1); break; default: setChunk(0); }',
    '    if (props.stream) { for await (const next of props.stream) setChunk(next); }',
    '    if (id > 2) { try { setData(await fetchItem(id)); } catch { setFailed(true); } }',
    '  });',
    '  return [data, chunk, failed];',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('an await in one switch case does not suspend the other cases', () => {
  const code = 'declare function fetchItem(id: number): Promise<number>;\nexport function Page(props: { id: number }) { const [data, setData] = createSignal(0); createEffect(() => props.id, async (id) => { switch (id) { case 1: await fetchItem(id); setData(1); break; case 2: setData(2); break; default: break; } }); return data; }';
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setData)']);
});

test('a write awaited in the same expression still runs before the suspension', () => {
  const code = 'export function Page() { const [busy, setBusy] = createSignal(false); createEffect(() => busy(), () => { void (async () => { await Promise.resolve(setBusy(true)); })(); }); return busy; }';
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setBusy)']);
});

test('only the setter of a createSignal pair is a write: getters, props and look-alikes are not', () => {
  const code = [
    'export function Page(props: { setOpen: (open: boolean) => void }) {',
    '  const [open] = createSignal(false);',
    '  const setLabel = (label: string) => label.length;',
    '  const [first, second] = [() => 1, (next: number) => next];',
    '  createEffect(() => open(), (value) => { props.setOpen(value); setLabel("x"); second(first()); });',
    '  return open;',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('each setter is reported once per effect, however often it is called', () => {
  const code = 'export function Page() { const [a, setA] = createSignal(0); const [b, setB] = createSignal(0); createEffect(() => a(), () => { setA(1); setA(2); setB(3); }); createEffect(() => b(), () => setA(4)); return [a, b]; }';
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setA)', 'web/Page.tsx::Page::writes(setB)', 'web/Page.tsx::Page::writes(setA)#2']);
});

test('the effect of an effect bundle is scanned like a plain effect function, in every form', () => {
  const code = [
    'export function Page() {',
    '  const [count, setCount] = createSignal(0);',
    '  const [total, setTotal] = createSignal(0);',
    '  const [other, setOther] = createSignal(0);',
    '  const effect = () => setTotal(1);',
    '  createEffect(() => count(), { effect: () => setCount(0) });',
    '  createEffect(() => count(), { effect });',
    '  createEffect(() => count(), { effect: setOther });',
    '  return [count, total, other];',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setCount)', 'web/Page.tsx::Page::writes(setTotal)', 'web/Page.tsx::Page::writes(setOther)']);
});

test('the error arm of an effect bundle may record the error in a signal, while its effect arm is still checked', () => {
  const code = 'export function Page() { const [count, setCount] = createSignal(0); const [failure, setFailure] = createSignal<unknown>(null); createEffect(() => count(), { effect: () => setCount(1), error: (cause) => setFailure(cause) }); return [count, failure]; }';
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setCount)']);
});

test('a setter handed straight to createEffect as its effect is a write', () => {
  const code = 'export function Page(props: { query: string }) { const [query, setQuery] = createSignal(\'\'); createEffect(() => props.query, setQuery); return query; }';
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setQuery)']);
});

test('a Promise executor and runWithOwner run their callback on the spot', () => {
  const code = 'export function Page() { const [a, setA] = createSignal(0); const [b, setB] = createSignal(0); createEffect(() => a(), () => { void new Promise<void>((resolve) => { setA(1); resolve(); }); runWithOwner(null, () => setB(1)); }); return [a, b]; }';
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setA)', 'web/Page.tsx::Page::writes(setB)']);
});

test('a local function that only shares a synchronous caller name is not one', () => {
  const code = 'export function Page() { const [a, setA] = createSignal(0); const flush = (run: () => void) => Promise.resolve().then(run); createEffect(() => a(), () => { void flush(() => setA(1)); }); return a; }';
  assert.deepEqual(keys(code), []);
});

test('a generator helper does not run its body when called, and an overloaded helper is followed to its body', () => {
  const code = [
    'export function Page() {',
    '  const [a, setA] = createSignal(0);',
    '  const [b, setB] = createSignal(0);',
    '  function* steps() { setA(1); yield 1; }',
    '  function reset(): void;',
    '  function reset(value: number): void;',
    '  function reset(value = 0) { setB(value); }',
    '  createEffect(() => a(), () => { steps(); reset(); });',
    '  return [a, b];',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setB)']);
});

test('a recursive helper is followed once', () => {
  const code = 'export function Page() { const [count, setCount] = createSignal(0); function step(left: number): void { if (left > 0) step(left - 1); else setCount(left); } createEffect(() => count(), () => step(3)); return count; }';
  assert.deepEqual(keys(code), ['web/Page.tsx::Page::writes(setCount)']);
});

test('an effect with a constant compute is the mount hack', () => {
  const code = [
    'export function Dialog() {',
    '  createEffect(() => undefined, () => canvas.draw(1));',
    '  createEffect(() => {}, () => canvas.draw(2));',
    '  createEffect(() => null, () => canvas.draw(3));',
    '  createEffect(function () { return; }, () => canvas.draw(4));',
    '  createEffect(() => void 0, () => canvas.draw(5));',
    '}',
  ].join('\n');
  const [first, ...rest] = diagnose(restrictedCreateEffect, `${SOLID}${code}`, 'web/Page.tsx');
  assert.equal(first.key, 'web/Page.tsx::Dialog::mount-hack');
  assert.match(first.message, /tracks nothing and only runs once after mount: use `onSettled`/);
  assert.deepEqual(rest.map((diagnostic) => diagnostic.key), ['web/Page.tsx::Dialog::mount-hack#2', 'web/Page.tsx::Dialog::mount-hack#3', 'web/Page.tsx::Dialog::mount-hack#4', 'web/Page.tsx::Dialog::mount-hack#5']);
});

test('the mount hack that also writes a signal is reported for both', () => {
  const code = 'export function Sprite() { const [inSpot, setInSpot] = createSignal(false); createEffect(() => undefined, () => { setInSpot(true); }); return inSpot; }';
  assert.deepEqual(keys(code), ['web/Page.tsx::Sprite::mount-hack', 'web/Page.tsx::Sprite::writes(setInSpot)']);
});

test('effects that only touch the DOM, a canvas or audio from tracked values are clean', () => {
  const code = [
    'export function Chart(props: { value: number; title: string }) {',
    '  const [scale] = createSignal(2);',
    '  createEffect(() => props.value * scale(), (scaled) => { canvas.width = scaled; canvas.draw(scaled); });',
    '  createEffect(() => props.title, (title) => { button.addEventListener(title, () => canvas.draw(0)); });',
    '  createEffect((previous?: number) => previous ?? 0, () => undefined);',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});
