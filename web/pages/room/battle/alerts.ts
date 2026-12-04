import { notifier } from '../../../state/audio.ts';
import type { ChatMessage } from '../chat.ts';
import type { BattleFrame, Challenge, CountdownFrame, LobbyFrame, PlayerTag, PreviewFrame } from './battle.ts';

export type RoomFrame =
  | { type: 'error'; error: string }
  | { type: 'chatLog'; messages: ChatMessage[] }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'watch'; open: boolean }
  | { type: 'closed'; reason?: 'expired' }
  | { type: 'reopened'; host: boolean }
  | { type: 'waiting'; watchers: number }
  | LobbyFrame
  | CountdownFrame
  | PreviewFrame
  | BattleFrame;

const rivalOf = (sides: PlayerTag[] | undefined, you: number): string => sides?.find((_, i) => i !== you)?.name ?? 'Tu rival';

export function createRoomAlerts(challenge: Pick<Challenge, 'id' | 'status'>) {
  let open = challenge.status === 'open';
  let waitingOnYou = false;
  let times = 0;
  return {
    check(frame: RoomFrame) {
      if (frame.type !== 'lobby') waitingOnYou = false;
      if (!('you' in frame) || frame.you === null) return;
      const you = frame.you;
      if (frame.type === 'lobby' && 'players' in frame) {
        const rival = rivalOf(frame.players, you);
        if (open && you === 0) notifier.notify(`full:${challenge.id}:${++times}`, '¡Tu sala se llenó!', `${rival} entró a tu sala. Aprieta «¡Estoy listo!» para empezar.`);
        open = false;
        const othersReady = frame.players.every((player, i) => i === you || player.ready);
        const onlyYou = !frame.players[you].ready && othersReady;
        if (onlyYou && !waitingOnYou) notifier.notify(`ready:${challenge.id}:${++times}`, 'Solo faltas tú', `${rival} está listo. Aprieta «¡Estoy listo!» para que parta la pelea.`);
        waitingOnYou = onlyYou;
        return;
      }
      if ('preview' in frame) {
        if (!frame.preview.sides[you]?.ready) notifier.notify(`pick:${challenge.id}`, '¡Elige tu equipo!', `Tu pelea contra ${rivalOf(frame.preview.sides, you)} está por empezar.`);
        return;
      }
      if (!('state' in frame)) return;
      const state = frame.state;
      if (state.status !== 'active' || !frame.actions?.length || frame.forced) return;
      const mustSwitch = Boolean(state.sides[you]?.mustSwitch);
      notifier.notify(`turn:${challenge.id}:${state.turn}:${mustSwitch}`, mustSwitch ? '¡Elige quién entra!' : '¡Te toca!', `Turno ${state.turn} contra ${rivalOf(state.sides, you)}.`);
    },
  };
}
