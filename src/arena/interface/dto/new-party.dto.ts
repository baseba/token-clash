import { z } from 'zod';
import { BATTLE_MODES } from '../../domain/challenge.js';
import { PARTNER_CHOICES, QUEUE_FORMATS } from '../../domain/party.js';

export const NewPartyDto = z.object({
  format: z.enum(QUEUE_FORMATS),
  mode: z.enum(BATTLE_MODES).default('team'),
  partner: z.enum(PARTNER_CHOICES).default('friend'),
  rematchOf: z.string().max(64).optional(),
});
export type NewPartyDto = z.infer<typeof NewPartyDto>;
