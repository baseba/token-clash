export const PARTY_SIZE = 6;
export const BATTLE_SIZE = 3;

export type MatchFormat = 'singles' | 'doubles' | 'duo';
export type QueueFormat = Exclude<MatchFormat, 'singles'>;
export const FORMAT_PICKS: Record<MatchFormat, number> = { singles: BATTLE_SIZE, doubles: 4, duo: 2 };
export const QUEUE_SEARCH: Record<QueueFormat, string> = { doubles: '', duo: '?formato=duo' };
export const TURN_SECONDS: Record<MatchFormat, number> = { singles: 60, doubles: 90, duo: 60 };

export type BattleMode = 'team' | 'random';
export const MODE_ICON: Record<BattleMode, string> = { team: 'bag', random: 'dice' };
export const MODE_LABEL: Record<BattleMode, string> = { team: 'Batalla con tu equipo', random: 'Batalla aleatoria' };

export type AiLevel = 'easy' | 'mid' | 'hard' | 'veryhard' | 'skynet';
export const AI_ORDER: AiLevel[] = ['easy', 'mid', 'hard', 'veryhard', 'skynet'];
export const AI_LABEL: Record<AiLevel, string> = { easy: 'Fácil', mid: 'Media', hard: 'Difícil', veryhard: 'Muy difícil', skynet: 'Skynet' };
