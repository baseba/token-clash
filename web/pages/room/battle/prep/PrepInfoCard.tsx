import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { AbilityChip } from '../../../../mon/AbilityChip.tsx';
import { GenderMark } from '../../../../mon/GenderMark.tsx';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { MoveDetails } from '../../../../details/MoveDetails.tsx';
import { natureClass, NatureMark, NatureTag } from '../../../../details/NatureParts.tsx';
import { Sprite } from '../../../../mon/Sprite.tsx';
import { TypeChips } from '../../../../mon/TypeChips.tsx';
import { STAT_ROWS, STAT_SHORT, statBreakdown } from '../../../../details/format.ts';
import type { Stats } from '../../../../api/mon.ts';
import type { PrepFighter } from '../battle.ts';
import { foeNames, matchupOf, type Foe } from './prep.ts';

export function StatChips(props: { fighter: CardFighter; base: Stats }) {
  return (
    <div class="stat-chips">
      <For each={STAT_ROWS}>
        {([label, stat]) => {
          const evs = () => props.fighter.evs?.[stat] ?? 0;
          return (
            <span class={natureClass(props.fighter, stat) ?? undefined} tabindex="0" data-tip={`${label}: ${statBreakdown(stat, props.base[stat], evs(), props.fighter.natureInfo)}`}>
              <small>
                {STAT_SHORT[stat]}
                <NatureMark fighter={props.fighter} stat={stat} />
              </small>
              <b>{props.fighter.stats[stat]}</b>
              <Show when={evs() >= 4} fallback={<small class="ev-gain none">·</small>}>
                <small class="ev-gain" data-tip={`${evs()} EVs: ya incluidos en el número`}>
                  (+{Math.floor(evs() / 4)})
                </small>
              </Show>
            </span>
          );
        }}
      </For>
    </div>
  );
}

export function MatchupBadges(props: { fighter: PrepFighter; foes: readonly Foe[] }) {
  const matchup = () => matchupOf(props.fighter, props.foes);
  return (
    <Show when={props.foes.length}>
      <span class="matchup">
        <span
          class={`mu up${matchup().strong.length ? '' : ' none'}`}
          tabindex="0"
          data-tip={matchup().strong.length ? `${matchup().byMoves ? 'Sus movimientos' : 'Sus tipos'} pegan súper eficaz a: ${foeNames(matchup().strong)}` : 'No tiene ventaja de tipo contra el rival'}
        >
          <Glyph name="swords" />
          {` ${matchup().strong.length}`}
        </span>
        <span class={`mu down${matchup().weak.length ? '' : ' none'}`} tabindex="0" data-tip={matchup().weak.length ? `Lo amenazan por tipo: ${foeNames(matchup().weak)}` : 'Ningún rival le pega súper eficaz por tipo'}>
          <Glyph name="shield" />
          {` ${matchup().weak.length}`}
        </span>
      </span>
    </Show>
  );
}

export type CardFighter = Pick<PrepFighter, 'name' | 'gender' | 'types' | 'abilityInfo' | 'natureInfo' | 'speciesBase' | 'evs' | 'moves' | 'sprite' | 'shiny'> & { stats: PrepFighter['stats'] };

export function PrepInfoCard(props: { fighter: CardFighter; own: boolean; foes: readonly Foe[]; close: () => void; action?: JSX.Element; subtitle?: JSX.Element; matchup?: JSX.Element; extra?: JSX.Element }) {
  const matchup = () => matchupOf(props.fighter, props.foes);
  return (
    <div class="info-card prep-info-card">
      <button class="info-close" type="button" aria-label="Cerrar" onClick={() => props.close()}>
        ×
      </button>
      <header>
        <div class="info-sprite">
          <Sprite mon={props.fighter} />
        </div>
        <div>
          <h2>
            {props.fighter.name} <GenderMark gender={props.fighter.gender} />
          </h2>
          {props.subtitle}
          <TypeChips types={props.fighter.types ?? []} />
          <Show when={props.own ? props.fighter.abilityInfo : null}>
            {(ability) => (
              <p class="prep-ability">
                <AbilityChip info={ability()} /> <span class="muted small">{ability().desc}</span>
              </p>
            )}
          </Show>
        </div>
      </header>
      <Show
        when={props.matchup}
        keyed
        fallback={
          <section class="prep-matchup">
            <Show when={matchup().strong.length || matchup().weak.length} fallback={<p class="muted">Sin ventajas ni amenazas de tipo contra el otro equipo.</p>}>
              <Show when={matchup().strong.length}>
                <p>
                  <span class="tag-strong">
                    <Glyph name="swords" /> Fuerte contra{' '}
                  </span>
                  {foeNames(matchup().strong)}
                </p>
              </Show>
              <Show when={matchup().weak.length}>
                <p>
                  <span class="tag-weak">
                    <Glyph name="shield" /> Cuidado con{' '}
                  </span>
                  {foeNames(matchup().weak)}
                </p>
              </Show>
            </Show>
          </section>
        }
      >
        {(slot) => slot}
      </Show>
      <Show when={props.own ? props.fighter.speciesBase : undefined}>
        {(base) => (
          <section>
            <div class="stats-head">
              <h3>Stats</h3>
              <NatureTag fighter={props.fighter} />
            </div>
            <StatChips fighter={props.fighter} base={base()} />
          </section>
        )}
      </Show>
      <Show
        when={props.own}
        fallback={
          <section>
            <p class="muted small">Sus movimientos y su habilidad se descubren durante la pelea.</p>
          </section>
        }
      >
        <section>
          <ul class="info-moves">
            <For each={props.fighter.moves}>
              {(move) => (
                <li>
                  <MoveDetails move={move} />
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
      {props.extra}
      <Show when={props.action}>{(action) => <div class="prep-info-action">{action()}</div>}</Show>
    </div>
  );
}
