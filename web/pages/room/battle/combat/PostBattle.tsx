import { createSignal, Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { api } from '../../../../api/client.ts';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { trainerShort } from '../../names.ts';
import { me } from '../../../../auth/session.ts';
import { toast } from '../../../../state/toast.ts';
import { battlePath, type BattleFrame, type Challenge } from '../battle.ts';
import { SayBox } from '../../../../ui/SayBox.tsx';
import { QUEUE_SEARCH, type QueueFormat } from '../../../../lib/battle.ts';
import { sideTitle } from './duo.ts';

const OUTCOME_ICON = { draw: 'draw', watch: 'trophy', win: 'trophy', lose: 'skull' } as const;

const queueOf = (challenge: Challenge): QueueFormat | null => {
  if (challenge.format === 'duo') return 'duo';
  return !challenge.ai && challenge.format === 'doubles' ? 'doubles' : null;
};

const QUEUE_REMATCH: Record<QueueFormat, string> = { doubles: ' Buscar otra · Solocola', duo: ' Revancha · 2 vs 2' };

async function playAgain(challenge: Challenge): Promise<string> {
  const queue = queueOf(challenge);
  if (queue) {
    const { party } = await api<{ party: { id: string; leaderId: string; members: { id: string; name: string }[] } }>('/api/parties', { method: 'POST', body: { format: queue, mode: challenge.mode, ...(queue === 'duo' ? { rematchOf: challenge.id } : {}) } });
    const leader = party.members.find((member) => member.id === party.leaderId);
    if (leader && leader.id !== me()?.id) toast(`Te uniste a la sala de ${leader.name}`);
    return `/cola/${party.id}${QUEUE_SEARCH[queue]}`;
  }
  const { challenge: next, joined } = await api<{ challenge: Challenge; joined: boolean }>('/api/challenges', {
    method: 'POST',
    body: { mode: challenge.mode, ...(challenge.ai ? { ai: challenge.ai } : { visibility: challenge.visibility }), ...(challenge.format === 'doubles' ? { format: 'doubles' } : {}) },
  });
  if (joined) toast(`Te uniste a la sala de ${next.host.name}`);
  return battlePath(next.id);
}

const rematchLabel = (challenge: Challenge): string => {
  const queue = queueOf(challenge);
  if (queue) return QUEUE_REMATCH[queue];
  if (challenge.ai) return ' Revancha';
  return challenge.visibility === 'public' ? ' Buscar otra pelea' : ' Revancha (sala privada)';
};

function RematchButton(props: { challenge: Challenge }) {
  const navigate = useNavigate();
  const [pending, setPending] = createSignal(false);
  const rematch = async () => {
    setPending(true);
    try {
      navigate(await playAgain(props.challenge));
    } catch (failure) {
      toast((failure as Error).message);
      setPending(false);
    }
  };
  return (
    <button type="button" class="btn primary" disabled={pending()} onClick={rematch}>
      <Glyph name="swords" />
      {rematchLabel(props.challenge)}
    </button>
  );
}

export function PostBattle(props: { challenge: Challenge; frame: BattleFrame }) {
  const state = () => props.frame.state;
  const you = () => props.frame.you;
  const won = () => state().winner === you();
  const outcome = () => (state().winner === null ? 'draw' : you() === null ? 'watch' : won() ? 'win' : 'lose');
  const title = () => {
    const winner = state().winner;
    if (winner === null) return 'Empate';
    if (props.frame.duo) return you() === null ? `¡Ganan ${sideTitle(props.frame, winner)}!` : won() ? '¡Ganaron!' : 'Perdieron…';
    return you() === null ? `¡Gana ${trainerShort(state().sides[winner].name)}!` : won() ? '¡Ganaste!' : 'Perdiste…';
  };
  const guestLine = () => {
    const staging = props.challenge.staging;
    const seat = you();
    if (!staging?.guestSays || seat === null) return null;
    return { speaker: trainerShort(state().sides[1 - seat].name), text: won() ? staging.guestSays.lose : staging.guestSays.win, avatar: staging.guestAvatar };
  };
  const casual = () => !props.challenge.tournament && !props.challenge.staging;
  return (
    <div class={`post-battle ${outcome()}`}>
      <div class="pb-head">
        <span class="pb-icon" aria-hidden="true">
          <Glyph name={OUTCOME_ICON[outcome()]} />
        </span>
        <h2 class="pb-title">{title()}</h2>
        <p class="pb-sub">{`${sideTitle(props.frame, 0)} vs ${sideTitle(props.frame, 1)} · ${state().turn} ${state().turn === 1 ? 'turno' : 'turnos'}`}</p>
      </div>
      <Show when={props.challenge.tournament}>
        <p class="muted pulse">Volviendo a las llaves del torneo…</p>
      </Show>
      <Show when={guestLine()}>{(line) => <SayBox speaker={line().speaker} text={line().text} mini={line().avatar} />}</Show>
      <div class="pb-actions">
        <Show when={me() && casual()}>
          <RematchButton challenge={props.challenge} />
        </Show>
        <Show when={props.challenge.tournament}>
          {(tour) => (
            <a class="btn primary" href={`/t/${tour().id}`} data-link="">
              <Glyph name="trophy" /> Ver llaves
            </a>
          )}
        </Show>
        <Show when={props.challenge.staging && you() !== null ? props.challenge.staging : null}>
          {(staging) => (
            <a class="btn primary" href={staging().returnTo} data-link="">
              <Glyph name="flag" />
              {won() ? ' Volver a la torre' : ' Ver tu subida'}
            </a>
          )}
        </Show>
        <Show when={me() && casual()}>
          <a class="btn" href="/coleccion" data-link="">
            <Glyph name="ball" /> Ajustar equipo
          </a>
        </Show>
        <a class="btn ghost" href="/" data-link="">
          <Glyph name="home" /> Inicio
        </a>
      </div>
    </div>
  );
}
