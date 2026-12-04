import { For, Show } from 'solid-js';
import { multText, stageMult } from './engine/stages.ts';
import { conditionsOf } from './engine/conditions.ts';
import { STAT, STAT_ROWS, statBreakdown } from '../../../../details/format.ts';
import type { BoostKey, FighterView, MoveView, StatKey } from '../../../../api/mon.ts';
import { AbilityChip } from '../../../../mon/AbilityChip.tsx';
import { BoostChips } from './BoostChips.tsx';
import { GenderMark } from '../../../../mon/GenderMark.tsx';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { MoveDetails } from '../../../../details/MoveDetails.tsx';
import { EvGain, natureClass, NatureMark, NatureTag } from '../../../../details/NatureParts.tsx';
import { Sprite } from '../../../../mon/Sprite.tsx';
import { TypeChips } from '../../../../mon/TypeChips.tsx';

const SEEN_MOVE_SLOTS = 4;

function StatCell(props: { fighter: FighterView; label: string; stat: StatKey }) {
  const stage = () => (props.stat === 'hp' ? 0 : (props.fighter.boosts?.[props.stat as BoostKey] ?? 0));
  const base = () => props.fighter.stats[props.stat] ?? 0;
  const breakdown = () => (props.fighter.speciesBase ? statBreakdown(props.stat, props.fighter.speciesBase[props.stat], props.fighter.evs?.[props.stat] ?? 0, props.fighter.natureInfo) : null);
  const className = () => [stage() > 0 ? 'up' : stage() < 0 ? 'down' : null, natureClass(props.fighter, props.stat)].filter(Boolean).join(' ') || undefined;
  const tip = () => [breakdown(), stage() ? `${base()} sin cambios · ${multText(props.stat, stage())}` : null].filter(Boolean).join(' · ') || undefined;
  return (
    <span class={className()} tabindex="0" data-tip={tip()}>
      <b>
        {Math.floor(base() * stageMult(props.stat, stage()))}
        <Show when={stage()}>
          <i aria-hidden="true">{stage() > 0 ? ' ▲' : ' ▼'}</i>
        </Show>
      </b>
      <span class="stat-name">
        {props.label}
        <NatureMark fighter={props.fighter} stat={props.stat} />
      </span>
      <EvGain fighter={props.fighter} stat={props.stat} />
    </span>
  );
}

export function InfoCard(props: { fighter: FighterView; own: boolean; owner: string; close: () => void }) {
  const fighter = () => props.fighter;
  const percent = () => Math.max(0, Math.round((fighter().hp / fighter().stats.hp) * 100));
  const conditions = () => conditionsOf(fighter());
  const boosted = () => (Object.keys(STAT) as BoostKey[]).some((key) => fighter().boosts?.[key]);
  const moves = (): (MoveView | null)[] => (props.own ? fighter().moves : [...fighter().moves, ...Array<null>(Math.max(0, SEEN_MOVE_SLOTS - fighter().moves.length)).fill(null)]);
  return (
    <div class="info-card">
      <button class="info-close" type="button" aria-label="Cerrar" onClick={() => props.close()}>
        ×
      </button>
      <header>
        <div class="info-sprite">
          <Sprite mon={fighter()} />
        </div>
        <div>
          <h2>
            <Show when={fighter().shiny}>
              <Glyph name="sparkle" label="Shiny" />{' '}
            </Show>
            {fighter().name}{' '}
            <GenderMark
              gender={fighter().gender}
              fallback={
                <span class="gender none" data-tip="Sin género: Atracción no le afecta ni la puede usar.">
                  ∅
                </span>
              }
            />
          </h2>
          <p class="muted small">
            {fighter().name !== fighter().speciesName ? `${fighter().speciesName} · ` : ''}
            {`Nv ${fighter().level} · de ${props.owner}`}
          </p>
          <TypeChips types={fighter().types} />
        </div>
      </header>
      <section>
        <h3>PS</h3>
        <p>{props.own ? `${fighter().hp} / ${fighter().stats.hp} PV (${percent()}%)` : `${percent()}%`}</p>
      </section>
      <section>
        <h3>Estado</h3>
        <Show when={conditions().length} fallback={<p class="muted">Sin problemas de estado.</p>}>
          <div class="cond-list">
            <For each={conditions()}>
              {(condition) => (
                <div class={`cond-row ${condition.key}`}>
                  <span class="cond-icon" aria-hidden="true">
                    <Glyph name={condition.icon} />
                  </span>
                  <div>
                    <b>{condition.name}</b>
                    <small>{condition.desc}</small>
                  </div>
                </div>
              )}
            </For>
          </div>
        </Show>
      </section>
      <section>
        <h3>Cambios de características</h3>
        <Show when={boosted()} fallback={<p class="muted">Sin cambios.</p>}>
          <div class="boost-list">
            <BoostChips boosts={fighter().boosts} long />
          </div>
        </Show>
      </section>
      <Show when={props.own}>
        <section>
          <div class="stats-head">
            <h3>Características</h3>
            <NatureTag fighter={fighter()} />
          </div>
          <div class="info-stats">
            <For each={STAT_ROWS}>{([label, stat]) => <StatCell fighter={fighter()} label={label} stat={stat} />}</For>
          </div>
        </section>
      </Show>
      <section>
        <h3>Habilidad</h3>
        <Show
          when={fighter().abilityInfo}
          fallback={
            <>
              <p>
                <span class="ability inert">Desconocida</span>
              </p>
              <p class="muted small">No sabes su habilidad hasta que se active en combate.</p>
            </>
          }
        >
          {(ability) => (
            <>
              <p>
                <AbilityChip info={ability()} />
              </p>
              <p>{ability().desc}</p>
              <Show when={ability().inert}>
                <p class="muted small">{ability().inert}</p>
              </Show>
            </>
          )}
        </Show>
      </section>
      <section>
        <h3>{props.own ? 'Movimientos' : 'Movimientos vistos'}</h3>
        <ul class="info-moves">
          <For each={moves()}>
            {(move) => (
              <Show when={move} fallback={<li class="muted">???</li>}>
                {(known) => (
                  <li>
                    <MoveDetails move={known()} />
                  </li>
                )}
              </Show>
            )}
          </For>
        </ul>
      </section>
    </div>
  );
}
