import { z } from 'zod';
import { QUEUE_FORMATS } from '../../domain/party.js';

export const NewPartyDto = z.object({ format: z.enum(QUEUE_FORMATS), rematchOf: z.string().max(64).optional() });
export type NewPartyDto = z.infer<typeof NewPartyDto>;
