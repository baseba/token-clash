import { For, Show } from 'solid-js';
import { AI_LABEL, type AiLevel, type BattleMode, QUEUE_SEARCH, type QueueFormat } from '../../lib/battle.ts';
import { Glyph } from '../../ui/Glyph.tsx';
import { shareMessage } from '../../served.ts';
import { InvitePanel } from '../room/InvitePanel.tsx';
import { SeatAvatar } from '../room/SeatCard.tsx';
import { TrainerName } from '../room/TrainerName.tsx';
import { trainerShort } from '../room/names.ts';

export interface PartyMember {
  id: string;
  name: string;
  online: boolean;
}

export interface PartySeat extends PartyMember {
  ai: AiLevel | null;
  avatar?: string | null;
  frame?: string | null;
}

export interface QueueParty {
  id: string;
  format: QueueFormat;
  mode: BattleMode;
  matchmaking: boolean;
  leaderId: string;
  members: PartyMember[];
  seats: (PartySeat | null)[];
  searching: number;
}

export const freeSeatCount = (party: QueueParty): number => party.seats.filter((seat) => !seat).length;

export const missingMembers = (party: QueueParty): PartyMember[] => party.members.filter((member) => !member.online);

function TakenSeat(props: { seat: PartySeat; leader: boolean; you: boolean; onFree: (() => void) | null }) {
  return (
    <div class={`seat${props.you ? ' is-you' : ''}${props.seat.online ? ' is-ready' : ' is-away'}`}>
      <SeatAvatar seat={props.seat} />
      <div class="seat-body">
        <span class="seat-name">
          <TrainerName name={props.seat.name} avatar={props.seat.avatar} />
          <Show when={props.leader}>
            <span data-tip="Armó la sala">
              <Glyph name="crown" label="Armó la sala" />
            </span>
          </Show>
          <Show when={props.you}>
            <span class="chip match-you">Tú</span>
          </Show>
        </span>
        <span class="seat-meta">
          <Show
            when={props.seat.ai}
            fallback={
              <Show
                when={props.seat.online}
                fallback={
                  <span class="seat-state">
                    <Glyph name="hourglass" /> Desconectado
                  </span>
                }
              >
                <span class="seat-state ok">
                  <Glyph name="check" /> Conectado
                </span>
              </Show>
            }
          >
            {(level) => (
              <span class="seat-state ok">
                <Glyph name="robot" /> {`IA · ${AI_LABEL[level()]}`}
              </span>
            )}
          </Show>
        </span>
      </div>
      <Show when={props.onFree}>
        {(free) => (
          <button class="btn sm ghost seat-x" type="button" aria-label={`Quitar a ${trainerShort(props.seat.name)}`} data-tip="Quitar" onClick={() => free()()}>
            ✕
          </button>
        )}
      </Show>
    </div>
  );
}

function FreeSeat(props: { hint: string; onAddAi: (() => void) | null }) {
  return (
    <div class="seat is-free">
      <div class="match-avatar is-free" aria-hidden="true">
        ?
      </div>
      <div class="seat-body">
        <b>Asiento libre</b>
        <span class="muted small">{props.hint}</span>
      </div>
      <Show when={props.onAddAi}>
        {(add) => (
          <button class="btn sm" type="button" onClick={() => add()()}>
            + IA
          </button>
        )}
      </Show>
    </div>
  );
}

export function TableSeats(props: { party: QueueParty; you: string | null; onAddAi: (seat: number) => void; onFree: (seat: number) => void }) {
  const leads = () => props.party.leaderId === props.you;
  const yourSide = () => (props.party.seats.findIndex((seat) => seat?.id === props.you) >= 2 ? 1 : 0);
  const freeHint = (side: number) => {
    if (props.party.matchmaking) return 'Lo llena la búsqueda';
    return side === yourSide() ? 'Para tu compañero' : 'Para la pareja rival';
  };
  const seatAt = (index: number) => {
    const seat = props.party.seats[index] ?? null;
    return (
      <Show when={seat} fallback={<FreeSeat hint={freeHint(index < 2 ? 0 : 1)} onAddAi={leads() ? () => props.onAddAi(index) : null} />}>
        {(shown) => <TakenSeat seat={shown()} leader={shown().id === props.party.leaderId} you={shown().id === props.you} onFree={leads() && index > 0 ? () => props.onFree(index) : null} />}
      </Show>
    );
  };
  const side = (index: 0 | 1) => (
    <div class={`seats seats-2 duo-side${index === yourSide() ? ' is-yours' : ''}`} aria-label={index === yourSide() ? 'Tu pareja' : 'Pareja rival'}>
      {seatAt(index * 2)}
      {seatAt(index * 2 + 1)}
    </div>
  );
  return (
    <div class="duo-table" aria-label="Asientos de la sala">
      {side(0)}
      <span class="duo-vs" aria-hidden="true">
        VS
      </span>
      {side(1)}
    </div>
  );
}

export function AiLevelPicker(props: { levels: AiLevel[]; level: AiLevel; onLevel: (level: AiLevel) => void }) {
  return (
    <div class="host-tools">
      <span class="nb-label">IA para los asientos libres</span>
      <select class="ai-level" aria-label="Dificultad de la IA" onChange={(event) => props.onLevel(event.currentTarget.value as AiLevel)}>
        <For each={props.levels}>
          {(level) => (
            <option value={level} selected={level === props.level}>
              {AI_LABEL[level]}
            </option>
          )}
        </For>
      </select>
    </div>
  );
}

export function PartyInvite(props: { party: QueueParty }) {
  const invite = () => shareMessage.duoInvite(props.party, `${location.origin}/cola/${props.party.id}${QUEUE_SEARCH.duo}`);
  return <InvitePanel invite={invite()} okMessage="Invitación copiada: mándasela a tus amigos" />;
}

export const leaderName = (party: QueueParty): string => trainerShort(party.members.find((member) => member.id === party.leaderId)?.name ?? '');
