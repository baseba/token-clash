import { resolve } from 'node:path';
import { run } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

const keepAlive = setInterval(() => undefined, 60_000);
const before = process.listeners('beforeExit');
const stream = run({ files: [resolve('other.spec.js')], isolation: 'none', concurrency: 1 });
const added = process.listeners('beforeExit').filter((listener) => !before.includes(listener));
const events = stream[Symbol.asyncIterator]();
let enqueued = 0;
let reported = 0;
let endedBeforeTheTestsCompleted = false;
while (enqueued === 0 || reported < enqueued) {
  const next = await events.next();
  if (next.done === true) {
    endedBeforeTheTestsCompleted = true;
    break;
  }
  if (next.value.type === 'test:enqueue' && next.value.data.nesting === 0) enqueued += 1;
  if ((next.value.type === 'test:pass' || next.value.type === 'test:fail') && next.value.data.nesting === 0) reported += 1;
}

async function drain(): Promise<'ended'> {
  for (let next = await events.next(); next.done !== true; next = await events.next());
  return 'ended';
}

const draining = drain();
const onItsOwn = await Promise.race([draining, delay(500, 'open' as const)]);
const [teardown] = added;
const finished: unknown = teardown === undefined ? undefined : Reflect.apply(teardown, process, [true]);
await finished;
const afterTeardown = await Promise.race([draining, delay(2_000, 'open' as const)]);
clearInterval(keepAlive);
process.stdout.write(
  JSON.stringify({
    beforeExitListenersAdded: added.length,
    topLevelTests: enqueued,
    endedBeforeTheTestsCompleted,
    afterTheTestsCompleted: onItsOwn,
    afterTeardown,
    beforeExitListenersLeft: process.listeners('beforeExit').filter((listener) => !before.includes(listener)).length,
  }),
);
process.exit(0);
