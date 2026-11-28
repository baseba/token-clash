import { createSignal, For, Repeat, Show } from 'solid-js';
import { ImportCard } from '../../components/auth/ImportCard.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { InvitePanel } from '../../components/InvitePanel.tsx';
import { ReadyButton, SeatCard } from '../../components/room/SeatCard.tsx';
import { AI_LABEL, type AiLevel } from '../../lib/battle.ts';
import { shareMessage } from '../../served.ts';
import { me } from '../../state/session.ts';
import { freeSeats, isSeated, lobbyCount, tournamentPath, type Tournament } from './tournament.ts';

export interface TournamentAction {
  (path: string, request?: { method?: string; body?: unknown }, after?: () => void): Promise<boolean>;
}

function FreeSeat(props: { host: boolean; onAddAi: () => void }) {
  return (
    <div class="seat is-free">
      <div class="match-avatar is-free" aria-hidden="true">
        ?
      </div>
      <div class="seat-body">
        <b>Asiento libre</b>
        <span class="muted small">Esperando jugador</span>
      </div>
      <Show when={props.host}>
        <button class="btn sm" type="button" onClick={() => props.onAddAi()}>
          + IA
        </button>
      </Show>
    </div>
  );
}

function HostTools(props: { tournament: Tournament; level: () => AiLevel; onLevel: (level: AiLevel) => void; onAddAi: (count: number) => void; selectRef: (select: HTMLSelectElement) => void }) {
  const free = () => freeSeats(props.tournament);
  return (
    <div class="host-tools">
      <span class="nb-label">Rellenar con IA</span>
      <select ref={props.selectRef} class="ai-level" aria-label="Dificultad de la IA" onChange={(event) => props.onLevel(event.currentTarget.value as AiLevel)}>
        <For each={props.tournament.aiLevels}>
          {(level) => (
            <option value={level} selected={level === props.level()}>
              {AI_LABEL[level]}
            </option>
          )}
        </For>
      </select>
      <button class="btn sm" disabled={!free()} onClick={() => props.onAddAi(1)}>
        + 1 IA
      </button>
      <button class="btn sm" disabled={!free()} onClick={() => props.onAddAi(free())}>
        {`Llenar ${free() || ''} asientos`.trim()}
      </button>
    </div>
  );
}

function LobbyActions(props: { tournament: Tournament; act: TournamentAction; onLeft: () => void }) {
  const free = () => freeSeats(props.tournament);
  const yourSeat = () => (props.tournament.you === null ? undefined : props.tournament.seats[props.tournament.you]);
  return (
    <div class="row center tour-actions">
      <Show
        when={yourSeat()}
        fallback={
          <Show when={me()}>
            <button class="btn primary" disabled={!free()} onClick={() => props.act('/join')}>
              <Show when={free()} fallback="Torneo lleno">
                <Glyph name="swords" /> Entrar al torneo
              </Show>
            </button>
          </Show>
        }
      >
        {(seat) => <ReadyButton ready={seat().ready} onToggle={(ready) => props.act('/ready', { body: { ready } })} />}
      </Show>
      <Show
        when={props.tournament.host}
        fallback={
          <Show when={isSeated(props.tournament)}>
            <button class="btn" onClick={() => props.act('/leave', {}, props.onLeft)}>
              Salir del torneo
            </button>
          </Show>
        }
      >
        <button class="btn danger" onClick={() => props.act('', { method: 'DELETE' }, props.onLeft)}>
          Cerrar torneo
        </button>
      </Show>
    </div>
  );
}

export function TournamentLobby(props: { tournament: Tournament; act: TournamentAction; onLeft: () => void; onImported: () => void }) {
  const [level, setLevel] = createSignal<AiLevel>('mid');
  let levelSelect: HTMLSelectElement | undefined;
  const addAi = (count: number) => props.act('/ai', { body: { level: levelSelect?.value ?? level(), count } });
  const invite = () => shareMessage.tournamentInvite(props.tournament, `${location.origin}${tournamentPath(props.tournament.id)}`);
  return (
    <>
      <section class="card">
        <div class="nb-head">
          <h2>Sala del torneo</h2>
          <p class="muted small">{lobbyCount(props.tournament)}</p>
        </div>
        <p class="muted">El torneo parte cuando la sala está llena y todos aprietan «¡Estoy listo!». Las IAs siempre están listas.</p>
        <InvitePanel invite={invite()} okMessage="Invitación al torneo copiada" />
        <Show when={props.tournament.host}>
          <HostTools tournament={props.tournament} level={level} onLevel={setLevel} onAddAi={addAi} selectRef={(select) => (levelSelect = select)} />
        </Show>
        <div class={`seats seats-${props.tournament.size}`}>
          <Repeat count={props.tournament.size}>
            {(i) => (
              <Show when={props.tournament.seats[i]} fallback={<FreeSeat host={props.tournament.host} onAddAi={() => addAi(1)} />}>
                {(seat) => <SeatCard seat={seat()} you={i === props.tournament.you} host={i === 0} onRemove={props.tournament.host && i > 0 ? () => props.act(`/seats/${i}`, { method: 'DELETE' }) : null} />}
              </Show>
            )}
          </Repeat>
        </div>
        <LobbyActions tournament={props.tournament} act={props.act} onLeft={props.onLeft} />
      </section>
      <Show when={!me()}>
        <section>
          <ImportCard onDone={props.onImported} />
        </section>
      </Show>
    </>
  );
}
