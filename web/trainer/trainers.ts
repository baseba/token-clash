import { trainerSprites } from '../served.ts';

export interface TrainerVariant {
  key: string;
  base: string;
  name?: string;
}

const VARIANTS_BY_KEY = new Map<string, TrainerVariant>(trainerSprites.TRAINER_VARIANTS.map((variant: TrainerVariant) => [variant.key, variant]));

export const trainerVariant = (key: string): TrainerVariant | undefined => VARIANTS_BY_KEY.get(key);

const baseTrainerLabel = (key: string): string =>
  key
    .replace(/_([mf])(?=$|_)/, (_, gender: string) => (gender === 'm' ? ' ♂' : ' ♀'))
    .replace(/_(\d)$/, ' $1')
    .replace(/_/g, ' ')
    .replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());

export function trainerLabel(key: string): string {
  const variant = VARIANTS_BY_KEY.get(key);
  if (variant) return variant.name ?? `${baseTrainerLabel(variant.base)} ${trainerSprites.variantColorName(variant)}`;
  return baseTrainerLabel(key);
}

function shortTrainer(key: string): string {
  const label = baseTrainerLabel(key).replace(/ (\d+|Alternate)$/, '');
  const gender = label.match(/ [♂♀]$/)?.[0] ?? '';
  const words = label.replace(/ [♂♀]$/, '').split(' ');
  return `${words.length > 2 ? words.at(-1) : words.join(' ')}${gender}`;
}

export function skinName(key: string): string {
  const variant = VARIANTS_BY_KEY.get(key);
  if (!variant) return shortTrainer(key);
  return variant.name ?? `${shortTrainer(variant.base)} ${trainerSprites.variantColorName(variant)}`;
}
