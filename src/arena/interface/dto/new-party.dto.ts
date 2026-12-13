import { z } from 'zod';
import { BATTLE_MODES, VISIBILITIES } from '../../domain/challenge.js';
import { QUEUE_FORMATS } from '../../domain/party.js';

export const NewPartyDto = z.object({
  format: z.enum(QUEUE_FORMATS),
  mode: z.enum(BATTLE_MODES).default('team'),
  visibility: z.enum(VISIBILITIES).default('private'),
  rematchOf: z.string().max(64).optional(),
});
export type NewPartyDto = z.infer<typeof NewPartyDto>;
