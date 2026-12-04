import { z } from 'zod';
import { BATTLE_MODES, MATCH_FORMATS, VISIBILITIES } from '../../domain/challenge.js';

export const NewChallengeDto = z.object({
  mode: z.enum(BATTLE_MODES).default('team'),
  visibility: z.enum(VISIBILITIES).default('public'),
  format: z.enum(MATCH_FORMATS).default('singles'),
  ai: z.string().optional(),
});
export type NewChallengeDto = z.infer<typeof NewChallengeDto>;
