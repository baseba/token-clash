import { createMemo, createSignal, onCleanup, Show } from 'solid-js';
import { api } from '../../api/client.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { LoadingScreen, loadingTextFor } from '../../components/LoadingScreen.tsx';
import { ago, compact, plural } from '../../lib/format.ts';
import { loadMe, me, sessionKnown } from '../../state/session.ts';
import { createFolds, FoldsContext, STATS_OPEN } from './Fold.tsx';
import { MyChallengesCard } from './MyChallengesCard.tsx';
import { RankingCard } from './Ranking.tsx';
import { NumbersCard, RecentCard, TopMonsSection, TournamentStatsSection } from './StatsCards.tsx';
import type { ServerStats, ServerTotals, TowerRecord } from './stats.ts';
import { fetchTowerRecords, TowerStatsCard } from './TowerStats.tsx';
import { TrainerSearch } from './TrainerSearch.tsx';

const LOADING_TEXT = loadingTextFor('/stats');

type StatsView = { phase: 'loading' } | { phase: 'failed'; message: string } | { phase: 'ready'; stats: ServerStats; climbs: TowerRecord[] };

function StatsHead(props: { stats: ServerStats }) {
  const totals = (): ServerTotals => props.stats.totals;
  return (
    <section>
      <div class="row between">
        <h1>Stats</h1>
        <div class="row">
          <span class="chip live-chip" tabindex="0" data-tip="Preparaciones y batallas con alguien mirando, incluidas las peleas contra la IA">
            <i class="live-dot" aria-hidden="true" />
            {`${plural(props.stats.live.battles, 'batalla', 'batallas')} en vivo`}
          </span>
          <span class="chip" tabindex="0" data-tip={totals().accounts > totals().trainers ? `${totals().accounts} cuentas: quien importó el mismo save en varias cuenta una sola vez` : 'Cada save cuenta una vez'}>
            <Glyph name="cap" />
            {` ${plural(totals().trainers, 'entrenador', 'entrenadores')}`}
          </span>
          <span class="chip" tabindex="0" data-tip="Pokémon distintos de todos los saves, sin contar dos veces los que se repiten entre cuentas">
            <Glyph name="ball" />
            {` ${compact(totals().pokemon)} Pokémon`}
          </span>
          <span class="chip">
            <Glyph name="sparkle" />
            {` ${totals().shinies} shiny`}
          </span>
          <span class="chip" tabindex="0" data-tip="Tokens de todos los saves según PokeTokenBar, una vez por save">
            <Glyph name="coin" />
            {` ${compact(totals().tokens)} tokens`}
          </span>
        </div>
      </div>
    </section>
  );
}

function Stats(props: { stats: ServerStats; climbs: TowerRecord[] }) {
  return (
    <FoldsContext value={createFolds(STATS_OPEN)}>
      <StatsHead stats={props.stats} />
      <section>
        <TrainerSearch />
      </section>
      <Show when={me()}>
        <section>
          <MyChallengesCard />
        </section>
      </Show>
      <section>
        <RankingCard ranking={props.stats.ranking} />
      </section>
      <section class="grid2">
        <RecentCard recent={props.stats.recent} />
        <NumbersCard totals={props.stats.totals} />
      </section>
      <Show when={props.stats.tournaments}>{(tournaments) => <TournamentStatsSection tournaments={tournaments()} />}</Show>
      <section>
        <TowerStatsCard records={props.climbs} />
      </section>
      <TopMonsSection mons={props.stats.topMons} />
      <section>
        <p class="muted small center">{`Versión ${props.stats.live.version} · servidor encendido ${ago(props.stats.live.startedAt)}`}</p>
      </section>
    </FoldsContext>
  );
}

export function StatsPage() {
  document.title = 'Stats · Token Clash';
  loadMe();
  const [view, setView] = createSignal<StatsView>({ phase: 'loading' });
  let current = true;
  onCleanup(() => (current = false));
  Promise.all([api<ServerStats>('/api/stats'), fetchTowerRecords()]).then(
    ([stats, climbs]) => current && setView({ phase: 'ready', stats, climbs }),
    (error: Error) => current && setView({ phase: 'failed', message: error.message }),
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
        <Show when={failure()} fallback={<LoadingScreen text={LOADING_TEXT} />}>
          {(message) => (
            <div class="card banner">
              <h2>No pude cargar las stats</h2>
              <p class="muted">{message()}</p>
            </div>
          )}
        </Show>
      }
    >
      {(loaded) => <Stats stats={loaded.stats} climbs={loaded.climbs} />}
    </Show>
  );
}
