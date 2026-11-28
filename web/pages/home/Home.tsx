import { Show, untrack, type Accessor } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { Glyph } from '../../components/Glyph.tsx';
import { PartyRow } from '../../components/PartyRow.tsx';
import { loadAchievements } from '../../lib/achievements.ts';
import { BATTLE_SIZE, PARTY_SIZE } from '../../lib/battle.ts';
import { compact } from '../../lib/format.ts';
import type { Me, RosterMon } from '../../state/session.ts';
import { CredentialsNudge, credentialsNudgeWanted } from './CredentialsNudge.tsx';
import { InstallNudge } from './InstallNudge.tsx';
import { NewBattleCard } from './NewBattleCard.tsx';
import { OpenRoomsCard } from './OpenRoomsCard.tsx';

export function Home(props: { me: Accessor<Me> }) {
  const navigate = useNavigate();
  const team = () => {
    const byId = new Map(props.me().roster.map((mon) => [mon.uid, mon]));
    return props.me().team.flatMap((uid) => byId.get(uid) ?? []);
  };
  const askForCredentials = untrack(() => credentialsNudgeWanted(props.me()));
  loadAchievements(untrack(props.me));
  return (
    <>
      <section>
        <div class="row between">
          <h1>Hola, {props.me().name}</h1>
          <div class="row">
            <span class="chip">
              <Glyph name="ball" /> {props.me().rosterSize} Pokémon
            </span>
            <span class="chip">
              <Glyph name="sparkle" /> {props.me().shinies} shiny
            </span>
            <span class="chip" tabindex="0" data-tip="Tokens totales según PokeTokenBar">
              <Glyph name="coin" /> {compact(props.me().totalTokens)} tokens
            </span>
          </div>
        </div>
      </section>
      <Show when={askForCredentials} fallback={<InstallNudge />}>
        <CredentialsNudge me={props.me()} />
      </Show>
      <section>
        <div class="team-head">
          <h2>
            Tu equipo{' '}
            <span class="party-count">
              {team().length}/{PARTY_SIZE}
            </span>
          </h2>
          <a class="btn sm primary" href="/coleccion" data-link="">
            <Glyph name="pencil" /> Editar en Colección
          </a>
        </div>
        <div class="party-board">
          <PartyRow team={team()} onEdit={(mon: RosterMon) => navigate(`/coleccion?p=${mon.uid}`)} />
          <p class="hint">
            En cada pelea eliges {BATTLE_SIZE} de estos {PARTY_SIZE}. Toca uno para editar sus movimientos y su habilidad en Colección.
          </p>
        </div>
      </section>
      <section>
        <NewBattleCard me={props.me()} />
      </section>
      <OpenRoomsCard />
    </>
  );
}
