export const PARTY_SIZE = 6;
export const BATTLE_SIZE = 3;

export type BattleMode = 'team' | 'random';
export const MODE_ICON: Record<BattleMode, string> = { team: 'bag', random: 'dice' };
export const MODE_LABEL: Record<BattleMode, string> = { team: 'Batalla con tu equipo', random: 'Batalla aleatoria' };

export type AiLevel = 'easy' | 'mid' | 'hard' | 'veryhard' | 'skynet';
export const AI_ORDER: AiLevel[] = ['easy', 'mid', 'hard', 'veryhard', 'skynet'];
export const AI_LABEL: Record<AiLevel, string> = { easy: 'Fácil', mid: 'Media', hard: 'Difícil', veryhard: 'Muy difícil', skynet: 'Skynet' };

const AI_TITLE = / - (fácil|media|difícil|muy difícil|skynet)$/i;
export const trainerShort = (name: string | null | undefined): string => String(name ?? '').replace(AI_TITLE, '');
export const trainerTitle = (name: string | null | undefined): string | null => AI_TITLE.exec(String(name ?? ''))?.[1] ?? null;
export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function nameSize(name: string): 'name-xl' | 'name-l' | null {
  const length = trainerShort(name).length;
  return length > 16 ? 'name-xl' : length > 10 ? 'name-l' : null;
}

export const initialOf = (name: string): string => (name.trim()[0] ?? '?').toUpperCase();

const AI_COLORS: Record<string, string> = {
  'crubio ai': '#ef476f',
  'andy ai': '#f78c6b',
  'bryan ai': '#e9b949',
  'esteban ai': '#06d6a0',
  'ferlo ai': '#118ab2',
  'gon ai': '#8338ec',
  'joa ai': '#ff006e',
  'nacho juan ai': '#3a86ff',
  'nico santi ai': '#fb5607',
  'nora ai': '#8ac926',
  'valde ai': '#1982c4',
  'mirror ai': '#9b5de5',
  'tom ai': '#e76f51',
  'yuwen ai': '#2a9d8f',
  'alvaro ai': '#c77dff',
};

export function aiColor(name: string): string {
  const base = name.replace(/ - [^-]+$/, '');
  if (AI_COLORS[base]) return AI_COLORS[base];
  let hash = 0;
  for (const letter of base) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360} 70% 55%)`;
}
