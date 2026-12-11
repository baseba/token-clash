import type { MoveReach } from '../../../catalog/domain/creatures.js';
import { MOVE_RULES, type MoveRule } from './move-rules.js';

export type DoublesCut = 'movesAllies' | 'redirects' | 'carriesTarget' | 'answersAttacker' | 'callsMoves' | 'revives' | 'unaudited';

const CUT_BY_NAME: Record<string, DoublesCut> = {
  'hold-hands': 'movesAllies',
  'gear-up': 'movesAllies',
  'magnetic-flux': 'movesAllies',
  spotlight: 'redirects',
  'sky-drop': 'carriesTarget',
  bide: 'answersAttacker',
  'sleep-talk': 'callsMoves',
  metronome: 'callsMoves',
  assist: 'callsMoves',
  copycat: 'callsMoves',
  'mirror-move': 'callsMoves',
  'me-first': 'callsMoves',
  'revival-blessing': 'revives',
};

const AUDITED = new Set([
  'protect', 'detect', 'kings-shield', 'spiky-shield', 'baneful-bunker', 'obstruct', 'silk-trap', 'burning-bulwark', 'endure',
  'quick-guard', 'wide-guard', 'crafty-shield', 'substitute',
  'spikes', 'stealth-rock', 'toxic-spikes', 'sticky-web', 'tailwind', 'safeguard', 'mist', 'lucky-chant',
  'gravity', 'trick-room', 'wonder-room', 'mud-sport', 'water-sport', 'fairy-lock', 'court-change', 'tidy-up', 'haze', 'perish-song',
  'power-trick', 'belly-drum', 'focus-energy', 'laser-focus', 'magnet-rise', 'roost', 'ingrain', 'aqua-ring', 'stockpile', 'swallow',
  'imprison', 'destiny-bond', 'grudge', 'snatch', 'magic-coat', 'conversion', 'camouflage', 'jungle-healing', 'refresh', 'splash',
  'wish', 'healing-wish', 'lunar-dance', 'teleport', 'baton-pass', 'shed-tail',
  'follow-me', 'rage-powder', 'ally-switch',
  'magnitude', 'present', 'spit-up', 'rollout', 'ice-ball', 'uproar', 'rage', 'future-sight', 'doom-desire', 'nature-power',
]);

const NEEDS_A_PARTNER = new Set(['ally-switch', 'follow-me', 'rage-powder', 'after-you']);

export const doublesOnly = (id: string, reach: MoveReach | null): boolean => reach === 'adjacentAlly' || NEEDS_A_PARTNER.has(id);

const ONCE_PER_MOVE = ['fail', 'call', 'before', 'use', 'after'] as const satisfies readonly (keyof MoveRule)[];

export function doublesCut(id: string, reach: MoveReach | null): DoublesCut | null {
  const named = CUT_BY_NAME[id];
  if (named) return named;
  if (reach === 'scripted') return 'answersAttacker';
  const rule = MOVE_RULES[id];
  return rule && !AUDITED.has(id) && ONCE_PER_MOVE.some((hook) => hook in rule) ? 'unaudited' : null;
}
