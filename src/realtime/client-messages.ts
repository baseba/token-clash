import { z } from 'zod';

const token = z.string().optional().catch(undefined);
const picks = z.array(z.int()).catch([]);

const Aim = z.object({ side: z.int(), slot: z.int() });

const BattleAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('move'), move: z.int(), target: z.enum(['foe', 'self']).optional().catch(undefined), aim: Aim.optional().catch(undefined) }),
  z.object({ type: z.literal('switch'), to: z.int() }),
]);

export const ClientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('lobby'), token }),
  z.object({ type: z.literal('tour'), id: z.string().catch(''), token }),
  z.object({ type: z.literal('hello'), room: z.string().catch(''), token }),
  z.object({ type: z.literal('party'), id: z.string().catch(''), token }),
  z.object({ type: z.literal('party-search') }),
  z.object({ type: z.literal('party-stop') }),
  z.object({ type: z.literal('party-leave') }),
  z.object({ type: z.literal('party-ai'), level: z.string().catch('') }),
  z.object({ type: z.literal('party-seat-ai'), seat: z.int().catch(-1), level: z.string().catch('') }),
  z.object({ type: z.literal('party-seat-free'), seat: z.int().catch(-1) }),
  z.object({ type: z.literal('set-ready'), ready: z.boolean().catch(true) }),
  z.object({ type: z.literal('leave') }),
  z.object({ type: z.literal('seen'), turn: z.int().nonnegative().catch(0) }),
  z.object({ type: z.literal('choosing'), picks }),
  z.object({ type: z.literal('reroll'), index: z.int().catch(-1) }),
  z.object({ type: z.literal('pick'), picks }),
  z.object({ type: z.literal('act'), action: BattleAction.nullable().catch(null), actions: z.array(BattleAction.nullable().catch(null)).max(2).optional().catch(undefined) }),
  z.object({ type: z.literal('surrender') }),
  z.object({ type: z.literal('watch') }),
  z.object({ type: z.literal('chat'), text: z.string().catch('') }),
  z.object({ type: z.literal('radio'), station: z.string().nullable().catch(null) }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;
export type ClientMessageOf<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }>;

export function parseClientMessage(frame: string): { event: ClientMessage['type']; data: ClientMessage } | undefined {
  let json: unknown;
  try {
    json = JSON.parse(frame);
  } catch {
    return undefined;
  }
  const parsed = ClientMessage.safeParse(json);
  return parsed.success ? { event: parsed.data.type, data: parsed.data } : undefined;
}
