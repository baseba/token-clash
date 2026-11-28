import { createSignal, type Accessor } from 'solid-js';

export function createLive<T>(initial: T): [Accessor<T>, (next: T) => void] {
  let value = initial;
  const [changed, notify] = createSignal(undefined, { equals: false });
  const read = () => {
    changed();
    return value;
  };
  const write = (next: T) => {
    value = next;
    notify();
  };
  return [read, write];
}
