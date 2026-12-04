import { notifier } from '../../../state/audio.ts';
import type { BattleAction, BattleState, Challenge, LobbySeat, PlayerTag, PreviewState } from './battle.ts';

export interface RoomFrame {
  t?: string;
  you?: number | null;
  players?: LobbySeat[];
  preview?: PreviewState;
  state?: BattleState;
  actions?: BattleAction[];
  forced?: boolean;
}

const rivalOf = (sides: PlayerTag[] | undefined, you: number): string => sides?.find((_, i) => i !== you)?.name ?? 'Tu rival';

export function createRoomAlerts(challenge: Pick<Challenge, 'id' | 'status'>) {
  let open = challenge.status === 'open';
  let waitingOnYou = false;
  let times = 0;
  return {
    check(frame: RoomFrame) {
      const you = frame.you ?? null;
      if (frame.t !== 'lobby') waitingOnYou = false;
      if (you === null) return;
      if (frame.t === 'lobby' && frame.players) {
        const rival = rivalOf(frame.players, you);
        if (open && you === 0) notifier.notify(`full:${challenge.id}:${++times}`, '¡Tu sala se llenó!', `${rival} entró a tu sala. Aprieta «¡Estoy listo!» para empezar.`);
        open = false;
        const othersReady = frame.players.every((player, i) => i === you || player.ready);
        const onlyYou = !frame.players[you].ready && othersReady;
        if (onlyYou && !waitingOnYou) notifier.notify(`ready:${challenge.id}:${++times}`, 'Solo faltas tú', `${rival} está listo. Aprieta «¡Estoy listo!» para que parta la pelea.`);
        waitingOnYou = onlyYou;
        return;
      }
      if (frame.preview && !frame.preview.sides[you]?.ready) {
        notifier.notify(`pick:${challenge.id}`, '¡Elige tu equipo!', `Tu pelea contra ${rivalOf(frame.preview.sides, you)} está por empezar.`);
        return;
      }
      const state = frame.state;
      if (!state || state.status !== 'active' || !frame.actions?.length || frame.forced) return;
      const mustSwitch = Boolean(state.sides[you]?.mustSwitch);
      notifier.notify(`turn:${challenge.id}:${state.turn}:${mustSwitch}`, mustSwitch ? '¡Elige quién entra!' : '¡Te toca!', `Turno ${state.turn} contra ${rivalOf(state.sides, you)}.`);
    },
  };
}
