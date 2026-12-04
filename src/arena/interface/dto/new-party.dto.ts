import { z } from 'zod';
import { QUEUE_FORMATS } from '../../domain/party.js';

export const NewPartyDto = z.object({ format: z.enum(QUEUE_FORMATS) });
export type NewPartyDto = z.infer<typeof NewPartyDto>;
