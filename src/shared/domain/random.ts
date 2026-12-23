export function fnv1a(str: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    value ^= str.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

export function hash(str: string): number {
  let value = fnv1a(str);
  value ^= value >>> 16;
  value = Math.imul(value, 0x85ebca6b);
  value ^= value >>> 13;
  value = Math.imul(value, 0xc2b2ae35);
  value ^= value >>> 16;
  return value >>> 0;
}

export type Random = () => number;

export function rng(seed: number | string): Random {
  let a = typeof seed === 'number' ? seed >>> 0 : fnv1a(String(seed));
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled<T>(items: Iterable<T>, random: Random = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function drawWeighted<T>(options: T[], weights: number[], random: Random): T {
  let roll = random() * weights.reduce((sum, weight) => sum + weight, 0);
  const index = Math.max(0, weights.findIndex((weight) => (roll -= weight) <= 0));
  weights.splice(index, 1);
  return options.splice(index, 1)[0];
}
