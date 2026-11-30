import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { useParams } from '@solidjs/router';
import { api } from '../../api/client.ts';
import { AvatarPic } from '../../components/AvatarPic.tsx';
import { ContributorBadge } from '../../components/ContributorBadge.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { LoadingScreen, loadingTextFor } from '../../components/LoadingScreen.tsx';
import { ModeGlyph } from '../../components/ModeGlyph.tsx';
import { ago, compact, plural } from '../../lib/format.ts';
import { skinName, trainerLabel } from '../../lib/trainers.ts';
import { loadMe, sessionKnown } from '../../state/session.ts';
import { MonUsageGrid, MonUsageSection, NumberList, type NumberRow } from './StatsCards.tsx';
import { bestClimbs, percent, RESULT_CHIP, trainerPath, type TowerRecord, type TrainerProfile } from './stats.ts';
import { BestClimbsCard, fetchTowerRecords } from './TowerStats.tsx';
import { EloChip, isMe, TrainerLink } from './Trainers.tsx';
import { UsingCard } from './UsingCard.tsx';

const TRAINER_TITLE = 'Entrenador · Token Clash';

type TrainerView = { phase: 'loading' } | { phase: 'failed'; message: string } | { phase: 'ready'; profile: TrainerProfile; climbs: TowerRecord[] };

function profileRows(profile: TrainerProfile): NumberRow[] {
  const { record, collection, vsAi, tournaments } = profile;
  const aiBattles = vsAi.wins + vsAi.losses;
  return [
    ['swords', 'Batallas entre jugadores', record.games, record.games ? `ganó ${percent(record.winRate)}` : null],
    ['robot', 'Peleas contra la IA', aiBattles, aiBattles ? `${vsAi.wins} ganadas · ${vsAi.losses} perdidas` : null],
    ['trophy', 'Torneos', tournaments?.played ?? 0, tournaments ? `${plural(tournaments.titles, 'título', 'títulos')} · ${plural(tournaments.finals, 'final', 'finales')}` : null],
    ['ball', 'Pokémon en su colección', collection.pokemon, plural(collection.species, 'especie', 'especies')],
    ['sparkle', 'Shinies', collection.shinies],
    ['coin', 'Tokens', compact(collection.tokens), 'según PokeTokenBar'],
    ...(profile.lastSeen ? [['clock', 'Última vez en Token Clash', ago(profile.lastSeen)] satisfies NumberRow] : []),
  ];
}

function TrainerHead(props: { profile: TrainerProfile }) {
  const record = () => props.profile.record;
  const avatar = () => props.profile.avatar ?? '';
  return (
    <section class="card shop-head trainer-head">
      <div class="profile-identity">
        <AvatarPic avatar={props.profile.avatar} size="lg" frame={props.profile.using.frame?.key ?? null} />
        <div class="profile-who">
          <div class="profile-name-line">
            <h1>{props.profile.name}</h1>
            <ContributorBadge trainer={props.profile} />
            <Show when={isMe(props.profile)}>
              <span class="chip match-you">Tú</span>
            </Show>
          </div>
          <div class="row profile-meta">
            <span class="trainer-title skin-title" data-tip={trainerLabel(avatar())}>
              {skinName(avatar())}
            </span>
            <Show when={record().rank}>
              {(rank) => (
                <span class="chip" data-tip="Su puesto en el ranking de batallas entre jugadores">
                  <Glyph name="trophy" />
                  {` #${rank()}`}
                </span>
              )}
            </Show>
            <Show when={record().elo !== null}>
              <EloChip elo={record().elo ?? 0} />
            </Show>
            <span class="chip">
              <span class="w">{`${record().wins}V`}</span>
              {' · '}
              <span class="l">{`${record().losses}D`}</span>
            </span>
          </div>
        </div>
      </div>
      <Show when={isMe(props.profile)}>
        <a class="btn sm ghost" href="/perfil" data-link="">
          <Glyph name="gear" /> Editar tu perfil
        </a>
      </Show>
    </section>
  );
}

function TrainerBattles(props: { profile: TrainerProfile }) {
  return (
    <Show when={props.profile.recent.length} fallback={<p class="muted">Todavía no pelea contra otros jugadores.</p>}>
      <div class="list">
        <For each={props.profile.recent}>
          {(battle) => (
            <div class="item recent">
              <span class="recent-vs">
                <span class={['chip result-chip', RESULT_CHIP[battle.result][0]].filter(Boolean).join(' ')}>{RESULT_CHIP[battle.result][1]}</span>
                <span class="muted"> vs </span>
                <TrainerLink id={battle.rival.id} name={battle.rival.name} />
              </span>
              <a class="muted small recent-meta" href={`/b/${battle.id}`} data-link="">
                <ModeGlyph mode={battle.mode} />
                {`${battle.turns ? ` · ${battle.turns} turnos` : ''} · ${ago(battle.finishedAt)}`}
              </a>
            </div>
          )}
        </For>
      </div>
    </Show>
  );
}

function TrainerProfileView(props: { profile: TrainerProfile; climbs: TowerRecord[] }) {
  const climbs = createMemo(() => bestClimbs(props.climbs, props.profile.id));
  return (
    <>
      <TrainerHead profile={props.profile} />
      <section class="grid2">
        <div class="card">
          <h2>
            <Glyph name="trend" /> Sus stats
          </h2>
          <NumberList rows={profileRows(props.profile)} />
        </div>
        <div class="card">
          <h2>
            <Glyph name="clock" /> Sus batallas
          </h2>
          <TrainerBattles profile={props.profile} />
        </div>
      </section>
      <section>
        <UsingCard profile={props.profile} />
      </section>
      <Show when={climbs().length}>
        <section>
          <BestClimbsCard climbs={climbs()} />
        </section>
      </Show>
      <MonUsageSection title="Sus Pokémon más usados" note="Los que sacó a pelear contra otros jugadores">
        <MonUsageGrid mons={props.profile.favorites} empty="Aparecen cuando pelee contra otros jugadores." />
      </MonUsageSection>
    </>
  );
}

export function TrainerPage() {
  const params = useParams<{ id: string }>();
  const [view, setView] = createSignal<TrainerView>({ phase: 'loading' });
  let request = 0;
  onCleanup(() => (request += 1));
  loadMe();
  createEffect(
    () => params.id,
    (id) => {
      const sent = ++request;
      document.title = TRAINER_TITLE;
      setView({ phase: 'loading' });
      Promise.all([api<{ trainer: TrainerProfile }>(`/api/stats/trainers/${encodeURIComponent(id)}`).then((response) => response.trainer), fetchTowerRecords()]).then(
        ([profile, climbs]) => {
          if (sent !== request) return;
          document.title = `${profile.name} · Token Clash`;
          setView({ phase: 'ready', profile, climbs });
        },
        (error: Error) => sent === request && setView({ phase: 'failed', message: error.message }),
      );
    },
  );
  const ready = createMemo(() => {
    const shown = view();
    return shown.phase === 'ready' && sessionKnown() ? shown : undefined;
  });
  const failure = createMemo(() => {
    const shown = view();
    return shown.phase === 'failed' ? shown.message : undefined;
  });
  return (
    <Show
      when={ready()}
      keyed
      fallback={
        <Show when={failure()} fallback={<LoadingScreen text={loadingTextFor(trainerPath(params.id))} />}>
          {(message) => (
            <div class="card banner">
              <h2>No encontré a ese entrenador</h2>
              <p class="muted">{message()}</p>
              <a class="btn" href="/stats" data-link="">
                <Glyph name="trophy" /> Ver el ranking
              </a>
            </div>
          )}
        </Show>
      }
    >
      {(loaded) => <TrainerProfileView profile={loaded.profile} climbs={loaded.climbs} />}
    </Show>
  );
}
