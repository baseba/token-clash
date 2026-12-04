import { For, Show } from 'solid-js';
import { ReadyButton, SeatCard } from '../../SeatCard.tsx';
import type { Challenge, LobbyFrame } from '../battle.ts';
import { closeRoom } from './OpenLobby.tsx';

export function waitingCaption(frame: LobbyFrame): string | null {
  const pending = frame.players.filter((player) => !player.ready);
  if (!pending.length) return null;
  const youPending = frame.you !== null && !frame.players[frame.you].ready;
  const otherPending = pending.filter((player) => frame.players.indexOf(player) !== frame.you).map((player) => player.name);
  if (youPending && otherPending.length) return 'Faltan los dos.';
  if (youPending) return 'Falta que tú aprietes «¡Estoy listo!».';
  return `Esperando a ${otherPending.join(' y ')}…`;
}

export function DuelLobby(props: { challenge: Challenge; frame: LobbyFrame; send: (message: object) => boolean; navigate: (path: string) => void }) {
  const mine = () => props.frame.you !== null;
  const seat = () => (props.frame.you === null ? null : props.frame.players[props.frame.you]);
  const rivalAway = () => props.frame.players.some((player, i) => i !== props.frame.you && player.online === false);
  const leave = () => {
    props.send({ type: 'leave' });
    props.navigate('/');
  };
  return (
    <section class="card match duel-lobby">
      <h1>{mine() ? '¡Sala completa!' : 'Sala llena'}</h1>
      <p class="muted">{mine() ? 'Cuando los dos aprieten «¡Estoy listo!» parte la cuenta regresiva.' : `${props.frame.players[0].name} y ${props.frame.players[1].name} se están preparando. Puedes quedarte mirando.`}</p>
      <div class="seats seats-2">
        <For each={props.frame.players}>{(player, i) => <SeatCard seat={player} you={i() === props.frame.you} host={i() === 0} />}</For>
      </div>
      <Show when={waitingCaption(props.frame)}>{(caption) => <p class="match-caption">{caption()}</p>}</Show>
      <Show when={seat()}>
        {(own) => (
          <div class="row center">
            <ReadyButton ready={own().ready} resetKey={props.frame} onToggle={(ready) => Promise.resolve(props.send({ type: 'set-ready', ready }))} />
            <Show
              when={props.frame.you === 0}
              fallback={
                <button class="btn" onClick={leave}>
                  Salir de la sala
                </button>
              }
            >
              <button class="btn danger" onClick={() => void closeRoom(props.challenge, props.navigate)}>
                Cerrar sala
              </button>
            </Show>
          </div>
        )}
      </Show>
      <Show when={rivalAway() && mine()}>
        <p class="muted small">Tu rival se desconectó. Si no vuelve en 30 s, la sala se libera.</p>
      </Show>
    </section>
  );
}
