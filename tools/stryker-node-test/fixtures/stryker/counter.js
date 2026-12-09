export const GREETING = 'hello';

export function steps(target) {
  let count = 0;
  while (count < target) count += 1;
  return count;
}

export const clamp = (value) => (value > 10 ? 10 : value);

export function unused() {
  return 'never called';
}

let cached;

function buildLabels() {
  return ['ready'];
}

export function labels() {
  cached ??= buildLabels();
  return cached;
}
