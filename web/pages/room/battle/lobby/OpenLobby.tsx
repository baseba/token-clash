import { createSignal, For, Show } from 'solid-js';
import { api } from '../../../../api/client.ts';
import { ImportCard } from '../../../../auth/ImportCard.tsx';
import { AvatarPic } from '../../../../trainer/AvatarPic.tsx';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { InvitePanel } from '../../InvitePanel.tsx';
import { ModeGlyph } from '../../../../ui/ModeGlyph.tsx';
import { MonCard } from '../../../../roster/MonCard.tsx';
import { MODE_LABEL, PARTY_SIZE, TURN_SECONDS } from '../../../../lib/battle.ts';
import type { MonView } from '../../../../api/mon.ts';
import { shareMessage } from '../../../../served.ts';
import { me, type Me } from '../../../../auth/session.ts';
import { toast } from '../../../../state/toast.ts';
import { battlePath, DIE_FACES, type Challenge } from '../battle.ts';

export const closeRoom = async (challenge: Pick<Challenge, 'id'>, navigate: (path: string) => void) => {
  try {
    await api(`/api/challenges/${challenge.id}`, { method: 'DELETE' });
    navigate('/');
  } catch (failure) {
    toast((failure as Error).message);
  }
};

function DiceTeam(props: { size: number }) {
  return (
    <div class="mini-team">
      <For each={Array.from({ length: props.size }, (_, i) => i)}>
        {(i) => (
          <div class="mon mon-hidden" aria-label="Pokémon por sortear">
            <span class="badge">{i + 1}</span>
            <div class="die idle">{DIE_FACES[i % DIE_FACES.length]}</div>
            <div class="nm">???</div>
          </div>
        )}
      </For>
    </div>
  );
}

function HiddenTeam(props: { size: number }) {
  return (
    <div class="mini-team">
      <For each={Array.from({ length: props.size }, (_, i) => i)}>
        {(i) => (
          <div class="mon mon-hidden" aria-label="Pokémon oculto">
            <span class="badge">{i + 1}</span>
            <div class="ball" />
            <div class="nm">???</div>
          </div>
        )}
      </For>
    </div>
  );
}

function TeamCards(props: { team: MonView[] }) {
  return (
    <div class="mini-team">
      <For each={props.team}>{(mon, i) => <MonCard mon={mon} badge={i() + 1} stats rarity={false} />}</For>
    </div>
  );
}

const RandomHint = () => <p class="muted small">{`Cuando los dos estén listos, los dados sortean ${PARTY_SIZE} Pokémon de la colección de cada uno, sin repetir, con movimientos y habilidad al azar.`}</p>;

function ModeChip(props: { challenge: Challenge }) {
  return (
    <span class="chip">
      <ModeGlyph mode={props.challenge.mode} />
      {` ${MODE_LABEL[props.challenge.mode] ?? MODE_LABEL.team}`}
    </span>
  );
}

function HostLobby(props: { challenge: Challenge; navigate: (path: string) => void }) {
  const open = () => props.challenge.visibility === 'public';
  const invite = () => shareMessage.duelInvite(props.challenge, `${location.origin}${battlePath(props.challenge.id)}`);
  return (
    <>
      <section class="card">
        <h1 class="with-avatar">
          <AvatarPic avatar={props.challenge.host.avatar} size="lg" frame={props.challenge.host.frame} />
          <Glyph name={open() ? 'globe' : 'lock'} />
          {open() ? ' Tu sala está abierta' : ' Tu sala privada está lista'}
        </h1>
        <p class="muted">
          {open()
            ? 'Aparece en Salas abiertas del inicio y el primero que entre pelea contigo. También puedes mandar la invitación. Puedes recorrer Token Clash mientras esperas: te avisamos arriba y te traemos de vuelta cuando empiece. Si cierras la pestaña, la sala deja de aparecer.'
            : 'No aparece en Salas abiertas: copia la invitación y mándasela a quien quieras desafiar. Puedes recorrer Token Clash mientras esperas: te avisamos arriba cuando llegue.'}
        </p>
        <InvitePanel invite={invite()} okMessage="Invitación copiada, ¡a provocar!" />
        <div class="row">
          <ModeChip challenge={props.challenge} />
          <span class="muted pulse">
            <Glyph name="hourglass" /> Esperando rival…
          </span>
        </div>
      </section>
      <Show
        when={props.challenge.mode === 'random'}
        fallback={
          <section class="card">
            <h2>Tu equipo para esta pelea</h2>
            <TeamCards team={props.challenge.hostTeam} />
          </section>
        }
      >
        <section class="card">
          <h2>Tu equipo saldrá de los dados</h2>
          <DiceTeam size={props.challenge.hostTeamSize} />
          <RandomHint />
        </section>
      </Show>
      <section>
        <button class="btn danger" onClick={() => void closeRoom(props.challenge, props.navigate)}>
          Cerrar sala
        </button>
      </section>
    </>
  );
}

const teamOf = (trainer: Me): MonView[] => {
  const byId = new Map(trainer.roster.map((mon) => [mon.uid, mon]));
  return trainer.team.map((uid) => byId.get(uid)).filter((mon): mon is NonNullable<typeof mon> => Boolean(mon));
};

function GuestSide(props: { challenge: Challenge; onAccepted: () => void }) {
  const [accepting, setAccepting] = createSignal(false);
  const accept = async () => {
    setAccepting(true);
    try {
      await api(`/api/challenges/${props.challenge.id}/accept`, { method: 'POST' });
      props.onAccepted();
    } catch (failure) {
      toast((failure as Error).message);
      setAccepting(false);
    }
  };
  return (
    <Show when={me()} fallback={<ImportCard />}>
      {(trainer) => (
        <Show
          when={props.challenge.mode === 'random'}
          fallback={
            <div class="card">
              <h2>Tu equipo</h2>
              <TeamCards team={teamOf(trainer())} />
              <p class="muted small">
                ¿Otro equipo?{' '}
                <a href="/" target="_blank" rel="noopener">
                  Cámbialo en otra pestaña
                </a>{' '}
                y recarga esta.
              </p>
              <button class="btn primary" disabled={accepting()} onClick={accept}>
                <Glyph name="swords" />
                {props.challenge.visibility === 'public' ? ' Entrar a la sala' : ' Aceptar desafío'}
              </button>
            </div>
          }
        >
          <div class="card">
            <h2>Tu equipo saldrá de los dados</h2>
            <DiceTeam size={Math.min(PARTY_SIZE, trainer().rosterSize)} />
            <RandomHint />
            <button class="btn primary" disabled={accepting()} onClick={accept}>
              <Glyph name="dice" /> Aceptar y lanzar los dados
            </button>
          </div>
        </Show>
      )}
    </Show>
  );
}

function GuestLobby(props: { challenge: Challenge; onAccepted: () => void }) {
  const open = () => props.challenge.visibility === 'public';
  return (
    <>
      <section>
        <h1 class="with-avatar">
          <AvatarPic avatar={props.challenge.host.avatar} size="lg" frame={props.challenge.host.frame} />
          {open() ? `Sala de ${props.challenge.host.name}` : `${props.challenge.host.name} te desafía`}
        </h1>
        <div class="row">
          <ModeChip challenge={props.challenge} />
          <span class="muted">Pelea en vivo por turnos. Si alguien no elige en {TURN_SECONDS.singles} s, su Pokémon ataca solo.</span>
        </div>
      </section>
      <section class="vs">
        <div class="card">
          <h2>{`Equipo de ${props.challenge.host.name}`}</h2>
          <Show
            when={props.challenge.mode === 'random'}
            fallback={
              <Show
                when={props.challenge.hostTeam.length}
                fallback={
                  <>
                    <HiddenTeam size={props.challenge.hostTeamSize ?? 3} />
                    <p class="muted small">No sabrás qué Pokémon trae hasta que los saque al combate.</p>
                  </>
                }
              >
                <TeamCards team={props.challenge.hostTeam} />
              </Show>
            }
          >
            <DiceTeam size={props.challenge.hostTeamSize} />
            <p class="muted small">Nadie sabe qué le tocará hasta que rueden los dados.</p>
          </Show>
        </div>
        <div class="vs-mark">VS</div>
        <GuestSide challenge={props.challenge} onAccepted={props.onAccepted} />
      </section>
    </>
  );
}

export function OpenLobby(props: { challenge: Challenge; navigate: (path: string) => void; onAccepted: () => void }) {
  const mine = () => me()?.id === props.challenge.host.id;
  return (
    <Show when={mine()} fallback={<GuestLobby challenge={props.challenge} onAccepted={props.onAccepted} />}>
      <HostLobby challenge={props.challenge} navigate={props.navigate} />
    </Show>
  );
}
