import { For, Show } from 'solid-js';
import { QUEUE_SEARCH, type QueueFormat } from '../../lib/battle.ts';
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

export interface QueueParty {
  id: string;
  format: QueueFormat;
  leaderId: string;
  members: PartyMember[];
}

export const partyPartner = (party: QueueParty, you: string | null): PartyMember | null => party.members.find((member) => member.id !== you) ?? null;

function MemberSeat(props: { member: PartyMember; leader: boolean; you: boolean }) {
  return (
    <div class={`seat${props.you ? ' is-you' : ''}${props.member.online ? ' is-ready' : ' is-away'}`}>
      <SeatAvatar seat={{ name: props.member.name }} />
      <div class="seat-body">
        <span class="seat-name">
          <TrainerName name={props.member.name} />
          <Show when={props.leader}>
            <span data-tip="Armó la pareja">
              <Glyph name="crown" label="Armó la pareja" />
            </span>
          </Show>
          <Show when={props.you}>
            <span class="chip match-you">Tú</span>
          </Show>
        </span>
        <span class="seat-meta">
          <Show
            when={props.member.online}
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
        </span>
      </div>
    </div>
  );
}

function FreeSeat() {
  return (
    <div class="seat is-free">
      <div class="match-avatar is-free" aria-hidden="true">
        ?
      </div>
      <div class="seat-body">
        <b>Asiento libre</b>
        <span class="muted small">Esperando a tu compañero</span>
      </div>
    </div>
  );
}

export function PartySeats(props: { party: QueueParty; you: string | null }) {
  const seats = () => [0, 1].map((index) => props.party.members[index] ?? null);
  return (
    <div class="seats seats-2" aria-label="Tu pareja">
      <For each={seats()} keyed={false}>
        {(member) => (
          <Show when={member()} fallback={<FreeSeat />}>
            {(shown) => <MemberSeat member={shown()} leader={shown().id === props.party.leaderId} you={shown().id === props.you} />}
          </Show>
        )}
      </For>
    </div>
  );
}

export function PartyInvite(props: { party: QueueParty }) {
  const invite = () => shareMessage.duoInvite(props.party, `${location.origin}/cola/${props.party.id}${QUEUE_SEARCH.duo}`);
  return <InvitePanel invite={invite()} okMessage="Invitación copiada: mándasela a tu compañero" />;
}

export const leaderName = (party: QueueParty): string => trainerShort(party.members.find((member) => member.id === party.leaderId)?.name ?? '');
