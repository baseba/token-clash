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
