import { trainerSprites } from '../served.ts';

interface TrainerVariant {
  key: string;
  base: string;
  name?: string;
}

const VARIANTS_BY_KEY = new Map<string, TrainerVariant>(trainerSprites.TRAINER_VARIANTS.map((variant: TrainerVariant) => [variant.key, variant]));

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
