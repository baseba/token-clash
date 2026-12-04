import type { BoostKey, StatKey } from '../../../../../api/mon.ts';

export const signed = (amount: number): string => `${amount > 0 ? '+' : ''}${amount}`;

export function stageMult(key: StatKey | BoostKey, stage: number): number {
  const base = key === 'acc' || key === 'eva' ? 3 : 2;
  return stage >= 0 ? (base + stage) / base : base / (base - stage);
}

export const multText = (key: StatKey | BoostKey, stage: number): string => `×${stageMult(key, stage).toFixed(2).replace(/\.?0+$/, '')}`;
