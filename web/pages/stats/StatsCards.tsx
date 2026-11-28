import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Glyph } from '../../components/Glyph.tsx';
import { ModeGlyph } from '../../components/ModeGlyph.tsx';
import { Sprite } from '../../components/Sprite.tsx';
import { TypeChips } from '../../components/TypeChips.tsx';
import { WinLoss } from '../../components/WinLoss.tsx';
import { MODE_ICON } from '../../lib/battle.ts';
import { ago, plural } from '../../lib/format.ts';
import { Fold } from './Fold.tsx';
import { percent, type MonUsage, type RecentBattle, type ServerTotals, type TournamentStats } from './stats.ts';
import { isMe, TrainerLink } from './Trainers.tsx';

export type NumberRow = [icon: string, label: string, value: number | string, note?: string | null];

export function NumberList(props: { rows: NumberRow[] }) {
  return (
    <div class="list">
      <For each={props.rows}>
        {([icon, label, value, note]) => (
          <div class="item">
            <span class="num-label">
              <Glyph name={icon} />
              {` ${label}`}
              <Show when={note}>{(shown) => <small class="muted">{shown()}</small>}</Show>
            </span>
            <strong class="num-value">{value}</strong>
          </div>
        )}
      </For>
    </div>
  );
}

export function NumbersCard(props: { totals: ServerTotals }) {
  const rows = (): NumberRow[] => [
    ['swords', 'Batallas entre jugadores', props.totals.battles],
    [MODE_ICON.random, 'De ellas, aleatorias', props.totals.randomBattles],
    ['draw', 'De ellas, empates', props.totals.draws],
    ['clock', 'Turnos por batalla (promedio)', props.totals.avgTurns ?? '—'],
    ['robot', 'Peleas contra la IA', props.totals.aiBattles, props.totals.aiBattles ? `los jugadores ganaron ${percent(props.totals.aiWins / props.totals.aiBattles)}` : null],
    ['ball', 'Especies distintas en el servidor', props.totals.species],
    ['live', 'Jugadores activos', props.totals.activeNow, 'en los últimos 15 min'],
    ['calendar', 'Jugadores activos hoy', props.totals.activeToday, 'en las últimas 24 h'],
  ];
  return (
    <Fold title="En números" icon="trend">
      <NumberList rows={rows()} />
    </Fold>
  );
}

function Winner(props: { name: string; won: boolean }) {
  return (
    <span class={props.won ? 'winner' : undefined}>
      <Show when={props.won} fallback={props.name}>
        <Glyph name="trophy" />
        {` ${props.name}`}
      </Show>
    </span>
  );
}

export function RecentCard(props: { recent: RecentBattle[] }) {
  return (
    <Fold title="Batallas recientes" icon="clock">
      <Show when={props.recent.length} fallback={<p class="muted">Todavía no hay batallas entre jugadores.</p>}>
        <div class="list">
          <For each={props.recent}>
            {(battle) => (
              <a class="item recent" href={`/b/${battle.id}`} data-link="">
                <span class="recent-vs">
                  <Winner name={battle.host} won={battle.winner === 'host'} />
                  <span class="muted"> vs </span>
                  <Winner name={battle.guest} won={battle.winner === 'guest'} />
                  <Show when={!battle.winner}>
                    <span class="muted small"> · empate</span>
                  </Show>
                </span>
                <span class="muted small recent-meta">
                  <ModeGlyph mode={battle.mode} />
                  {`${battle.turns ? ` · ${battle.turns} turnos` : ''} · ${ago(battle.finishedAt)}`}
                </span>
              </a>
            )}
          </For>
        </div>
      </Show>
    </Fold>
  );
}

export function MonUsageGrid(props: { mons: MonUsage[]; ranked?: boolean; empty: string }) {
  return (
    <Show
      when={props.mons.length}
      fallback={
        <div class="card">
          <p class="muted">{props.empty}</p>
        </div>
      }
    >
      <div class="mons">
        <For each={props.mons}>
          {(mon, i) => (
            <div class="mon top-mon">
              <Show when={props.ranked}>
                <span class="badge">{`#${i() + 1}`}</span>
              </Show>
              <div>
                <Sprite mon={{ sprite: mon.sprite ?? '', shiny: false }} />
              </div>
              <div class="nm">{mon.name}</div>
              <div class="meta">
                <TypeChips types={mon.types} />
              </div>
              <div
                class="top-mon-line"
                tabindex={props.ranked ? 0 : undefined}
                data-tip={props.ranked ? `Peleó en ${plural(mon.uses, 'batalla', 'batallas')} y su equipo ganó ${plural(mon.wins, 'vez', 'veces')}` : undefined}
              >
                <b>{plural(mon.uses, 'batalla', 'batallas')}</b>
                <span class="muted">{` · ganó ${percent(mon.wins / mon.uses)}`}</span>
              </div>
            </div>
          )}
        </For>
      </div>
    </Show>
  );
}

export function MonUsageSection(props: { title: string; note: string; children: JSX.Element }) {
  return (
    <Fold section title={props.title} icon="fire" note={<span class="muted small">{props.note}</span>}>
      {props.children}
    </Fold>
  );
}

export function TopMonsSection(props: { mons: MonUsage[] }) {
  return (
    <MonUsageSection title="Pokémon más usados" note="Los que salieron a pelear en batallas entre jugadores">
      <MonUsageGrid mons={props.mons} ranked empty="Aparecen cuando haya batallas entre jugadores." />
    </MonUsageSection>
  );
}

const TOURNAMENT_NOTE = 'Solo cuentan los torneos terminados con al menos 2 personas. No suman al ranking de batallas 1 contra 1.';

export function TournamentStatsSection(props: { tournaments: TournamentStats }) {
  return (
    <section>
      <Fold
        title="Torneos"
        icon="trophy"
        note={
          <span class="muted small" tabindex="0" data-tip={TOURNAMENT_NOTE}>
            Aparte del ranking 1 contra 1
          </span>
        }
      >
        <Show when={props.tournaments.totals.tournaments} fallback={<p class="muted">Todavía no termina ningún torneo con al menos 2 personas. Arma uno desde el inicio.</p>}>
          <div class="row tour-totals">
            <span class="chip">{plural(props.tournaments.totals.tournaments, 'torneo', 'torneos')}</span>
            <span class="chip">{`${plural(props.tournaments.totals.matches, 'pelea', 'peleas')} de torneo`}</span>
            <span class="chip" tabindex="0" data-tip="Torneos que terminó ganando una IA">
              <Glyph name="robot" />
              {` ${plural(props.tournaments.totals.aiTitles, 'título', 'títulos')} de la IA`}
            </span>
          </div>
          <div class="grid2 tour-stats">
            <div>
              <h3>Campeones</h3>
              <div class="list rank-list">
                <For each={props.tournaments.ranking.slice(0, 10)}>
                  {(champion, i) => (
                    <div class={`item${isMe(champion) ? ' is-me' : ''}`}>
                      <span class="row">
                        <span class="rank">{`#${i() + 1}`}</span>
                        <span class="rank-who">
                          <strong>
                            <TrainerLink id={champion.id} name={champion.name} />
                          </strong>
                          <small class="muted">{`${plural(champion.played, 'torneo', 'torneos')} · ${plural(champion.finals, 'final', 'finales')}`}</small>
                        </span>
                      </span>
                      <span class="row rank-right">
                        <span class="chip">
                          <Glyph name="trophy" />
                          {` ${champion.titles}`}
                        </span>
                        <WinLoss trainer={champion} />
                      </span>
                    </div>
                  )}
                </For>
              </div>
            </div>
            <div>
              <h3>Últimos torneos</h3>
              <div class="list">
                <For each={props.tournaments.recent}>
                  {(tournament) => (
                    <a class="item recent" href={`/t/${tournament.id}`} data-link="">
                      <span>
                        <span class="winner">
                          <Glyph name="trophy" />
                          {` ${tournament.champion}`}
                        </span>
                        <span class="muted small">{` · Torneo de ${tournament.size}`}</span>
                      </span>
                      <span class="muted small recent-meta">
                        <ModeGlyph mode={tournament.mode} />
                        {` · ${plural(tournament.humans, 'jugador', 'jugadores')} · ${ago(tournament.finishedAt)}`}
                      </span>
                    </a>
                  )}
                </For>
              </div>
            </div>
          </div>
        </Show>
      </Fold>
    </section>
  );
}
