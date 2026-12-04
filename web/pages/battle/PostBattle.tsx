import { createSignal, Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { api } from '../../api/client.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { trainerShort } from '../../components/room/names.ts';
import { me } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';
import { battlePath, type BattleFrame, type Challenge } from './battle.ts';
import { SayBox } from '../../components/SayBox.tsx';

const OUTCOME_ICON = { draw: 'draw', watch: 'trophy', win: 'trophy', lose: 'skull' } as const;

function RematchButton(props: { challenge: Challenge }) {
  const navigate = useNavigate();
  const [pending, setPending] = createSignal(false);
  const rematch = async () => {
    setPending(true);
    try {
      const { challenge, joined } = await api<{ challenge: Challenge; joined: boolean }>('/api/challenges', {
        method: 'POST',
        body: { mode: props.challenge.mode, ...(props.challenge.ai ? { ai: props.challenge.ai } : { visibility: props.challenge.visibility }) },
      });
      if (joined) toast(`Te uniste a la sala de ${challenge.host.name}`);
      navigate(battlePath(challenge.id));
    } catch (failure) {
      toast((failure as Error).message);
      setPending(false);
    }
  };
  return (
    <button type="button" class="btn primary" disabled={pending()} onClick={rematch}>
      <Glyph name="swords" />
      {props.challenge.ai ? ' Revancha' : props.challenge.visibility === 'public' ? ' Buscar otra pelea' : ' Revancha (sala privada)'}
    </button>
  );
}

export function PostBattle(props: { challenge: Challenge; frame: BattleFrame }) {
  const state = () => props.frame.state;
  const you = () => props.frame.you;
  const won = () => state().winner === you();
  const outcome = () => (state().winner === null ? 'draw' : you() === null ? 'watch' : won() ? 'win' : 'lose');
  const title = () => (state().winner === null ? 'Empate' : you() === null ? `¡Gana ${trainerShort(state().sides[state().winner!].name)}!` : won() ? '¡Ganaste!' : 'Perdiste…');
  const casual = () => !props.challenge.tournament && !props.challenge.staging;
  return (
    <div class={`post-battle ${outcome()}`}>
      <div class="pb-head">
        <span class="pb-icon" aria-hidden="true">
          <Glyph name={OUTCOME_ICON[outcome()]} />
        </span>
        <h2 class="pb-title">{title()}</h2>
        <p class="pb-sub">{`${trainerShort(state().sides[0].name)} vs ${trainerShort(state().sides[1].name)} · ${state().turn} ${state().turn === 1 ? 'turno' : 'turnos'}`}</p>
      </div>
      <Show when={props.challenge.tournament}>
        <p class="muted pulse">Volviendo a las llaves del torneo…</p>
      </Show>
      <Show when={props.challenge.staging?.guestSays && you() !== null ? props.challenge.staging : null}>
        {(staging) => <SayBox speaker={trainerShort(state().sides[1 - you()!].name)} text={won() ? staging().guestSays!.lose : staging().guestSays!.win} mini={staging().guestAvatar} />}
      </Show>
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
