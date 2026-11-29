import { token } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';
import type { ChatMessage } from './chat.ts';
import { connectLive } from './live-socket.ts';

export interface TournamentFeedHandlers<Tournament> {
  onTournament: (tournament: Tournament) => void;
  onWatch?: (open: boolean) => void;
  onChatLog?: (messages: ChatMessage[]) => void;
  onChat?: (message: ChatMessage) => void;
}

export interface TournamentFeed {
  send: (message: object) => boolean;
  stop: () => void;
}

export function connectTournamentFeed<Tournament>(id: string, handlers: TournamentFeedHandlers<Tournament>): TournamentFeed {
  const live = connectLive(
    () => ({ t: 'tour', id, token: token() }),
    (message) => {
      if (message.t === 'tour') handlers.onTournament(message.tournament as Tournament);
      else if (message.t === 'watch') handlers.onWatch?.(message.open as boolean);
      else if (message.t === 'chatLog') handlers.onChatLog?.(message.messages as ChatMessage[]);
      else if (message.t === 'chat') handlers.onChat?.(message.message as ChatMessage);
      else if (message.t === 'error') toast(message.error as string);
    },
  );
  return { send: live.send, stop: live.stop };
}
