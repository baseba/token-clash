import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { AbilityChip } from '../../../mon/AbilityChip.tsx';
import { GenderMark } from '../../../mon/GenderMark.tsx';
import { Glyph } from '../../../ui/Glyph.tsx';
import { MoveDetails } from '../../../details/MoveDetails.tsx';
import { EvGain, natureClass, NatureMark, NatureTag } from '../../../details/NatureParts.tsx';
import { BallFrame } from '../../../roster/PartyRow.tsx';
import { Sprite } from '../../../mon/Sprite.tsx';
import { TypeChip, TypeChips } from '../../../mon/TypeChips.tsx';
import { STAT_ROWS, statBreakdown } from '../../../details/format.ts';
import type { Gender, MoveView, NatureInfo, Stats } from '../../../api/mon.ts';
import { PrepInfoCard } from '../../room/battle/prep/PrepInfoCard.tsx';
import { typeDefense, upcomingFoes, type EvoStep, type TowerMon, type TowerMonView, type TowerRun } from '../tower.ts';
import type { DialogSpec } from '../tower-store.ts';

export function ShinyName(props: { mon: Pick<TowerMonView, 'shiny' | 'name'> }) {
  return (
    <>
      <Show when={props.mon.shiny}>
        <Glyph name="sparkle" label="Shiny" />{' '}
      </Show>
      {props.mon.name}
    </>
  );
}

export function ExpBar(props: { mon: TowerMon }) {
  const percent = () => {
    if (props.mon.atCap) return 100;
    const span = Math.max(1, props.mon.exp.to - props.mon.exp.from);
    return Math.max(0, Math.min(100, ((props.mon.exp.now - props.mon.exp.from) / span) * 100));
  };
  return (
    <div class={`tw-exp${props.mon.atCap ? ' cap' : ''}`} aria-label={props.mon.atCap ? 'En el tope del piso' : `Experiencia ${Math.round(percent())}%`}>
      <i style={{ width: `${percent()}%` }} />
    </div>
  );
}

export interface StatsAfter {
  stats?: Partial<Stats>;
  natureInfo?: NatureInfo | null;
}

export function InfoStats(props: { mon: TowerMonView; after?: StatsAfter | null }) {
  return (
    <div class="info-stats">
      <For each={STAT_ROWS}>
        {([label, stat]) => {
          const now = () => props.mon.stats[stat];
          const next = () => props.after?.stats?.[stat] ?? now();
          const nature = () => ({ natureInfo: props.after?.natureInfo ?? props.mon.natureInfo });
          const className = () => [next() > now() ? 'up' : next() < now() ? 'down' : null, natureClass(nature(), stat)].filter(Boolean).join(' ') || undefined;
          return (
            <span class={className()} tabindex="0" data-tip={props.mon.speciesBase ? statBreakdown(stat, props.mon.speciesBase[stat], props.mon.evs?.[stat] ?? 0, props.mon.natureInfo) : undefined}>
              <b>{next() !== now() ? `${now()}→${next()}` : now()}</b>
              <span class="stat-name">
                {label}
                <NatureMark fighter={props.after ? { natureInfo: props.after.natureInfo ?? null } : props.mon} stat={stat} />
              </span>
              <EvGain fighter={props.mon} stat={stat} />
            </span>
          );
        }}
      </For>
    </div>
  );
}

export function EvoLine(props: { line: readonly EvoStep[] | undefined; current?: number | null; gender: Gender | null }) {
  return (
    <Show when={(props.line?.length ?? 0) >= 2}>
      <div class="tw-evo-line" aria-label="Línea evolutiva">
        <For each={props.line}>
          {(step, i) => (
            <>
              <Show when={i()}>
                <small>{step.level ? `Nv ${step.level}` : '→'}</small>
              </Show>
              <span class={`tw-evo-step${step.id === props.current ? ' here' : ''}`} data-tip={step.name}>
                <Sprite mon={{ sprite: step.sprite, shiny: false, rarity: 'common', gender: props.gender }} />
              </span>
            </>
          )}
        </For>
      </div>
    </Show>
  );
}

function EvoSection(props: { line: readonly EvoStep[] | undefined; current: number; gender: Gender | null }) {
  return (
    <Show when={(props.line?.length ?? 0) > 1}>
      <section>
        <h3>Evolución</h3>
        <EvoLine line={props.line} current={props.current} gender={props.gender} />
      </section>
    </Show>
  );
}

export function MoveBlock(props: { move: MoveView; fresh?: boolean }) {
  return (
    <ul class="info-moves">
      <li class={props.fresh ? 'mv-new' : undefined}>
        <MoveDetails move={props.move} />
      </li>
    </ul>
  );
}

export function TowerInfoCard(props: { mon: TowerMon; cap?: number | null; extra?: JSX.Element; moves?: boolean; ability?: boolean }) {
  return (
    <div class="info-card tw-info-card">
      <header>
        <div class="info-sprite">
          <Sprite mon={props.mon} />
        </div>
        <div>
          <h2>
            <ShinyName mon={props.mon} /> <GenderMark gender={props.mon.gender} />
          </h2>
          <p class="muted small">{`Nv ${props.mon.level}${props.cap ? ` · tope del piso ${props.cap}` : ''}`}</p>
          <TypeChips types={props.mon.types ?? []} />
          <Show when={props.mon.exp}>
            <ExpBar mon={props.mon} />
          </Show>
        </div>
      </header>
      <Show when={props.mon.speciesBase}>
        <section>
          <div class="stats-head">
            <h3>Características</h3>
            <NatureTag fighter={props.mon} />
          </div>
          <InfoStats mon={props.mon} />
        </section>
      </Show>
      <Show when={props.ability !== false && props.mon.abilityInfo}>
        {(info) => (
          <section>
            <h3>Habilidad</h3>
            <p>
              <AbilityChip info={info()} />
            </p>
            <p class="small">{info().desc}</p>
          </section>
        )}
      </Show>
      <Show when={props.moves !== false}>
        <section>
          <h3>Movimientos</h3>
          <ul class="info-moves">
            <For each={props.mon.moves}>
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
      <EvoSection line={props.mon.line} current={props.mon.speciesId} gender={props.mon.gender} />
    </div>
  );
}

function TypeDefense(props: { types: readonly string[] }) {
  const defense = () => typeDefense(props.types);
  const list = (rows: [string, number][]) => (
    <Show when={rows.length} fallback={<span class="muted">nada</span>}>
      <For each={rows}>
        {([type, times]) => (
          <span class="tw-def">
            <TypeChip type={type} />
            <Show when={times >= 4 || times === 0}>
              <small>{times >= 4 ? '×4' : '×0'}</small>
            </Show>
          </span>
        )}
      </For>
    </Show>
  );
  return (
    <section class="prep-matchup tw-defense">
      <p>
        <span class="tag-weak">
          <Glyph name="shield" /> Débil ante{' '}
        </span>
        {list(defense().weak)}
      </p>
      <p>
        <span class="tag-strong">
          <Glyph name="shield" /> Resiste{' '}
        </span>
        {list(defense().strong)}
      </p>
    </section>
  );
}

export function prepInfoDialog(run: TowerRun, mon: TowerMonView, options: { line?: readonly EvoStep[]; action?: (close: () => void) => JSX.Element }): DialogSpec {
  const foes = upcomingFoes(run);
  return {
    label: mon.name,
    bare: true,
    body: (close) => (
      <PrepInfoCard
        fighter={mon}
        own
        foes={foes}
        close={close}
        subtitle={<p class="muted small">{`Nv ${mon.level} · tope del piso ${run.cap}`}</p>}
        matchup={foes.length ? undefined : <TypeDefense types={mon.types ?? []} />}
        extra={<EvoSection line={options.line ?? []} current={mon.speciesId} gender={mon.gender} />}
        action={options.action?.(close)}
      />
    ),
  };
}

export function PartyCell(props: { mon: TowerMonView; selected?: boolean; order?: number | null; label?: string; onPick: () => void }) {
  return (
    <div
      class={`party-cell${props.selected ? ' selected' : ''}`}
      role="button"
      tabindex="0"
      aria-pressed={props.selected ? 'true' : 'false'}
      aria-label={props.label ?? props.mon.name}
      onClick={() => props.onPick()}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        props.onPick();
      }}
    >
      <Show when={props.order}>
        <span class="slot-num">{props.order}</span>
      </Show>
      <BallFrame mon={props.mon} />
      <div class="name-plate">
        <b>
          <ShinyName mon={props.mon} />
          <GenderMark gender={props.mon.gender} />
        </b>
        <small>{`Nv ${props.mon.level}`}</small>
        <TypeChips types={props.mon.types ?? []} />
      </div>
    </div>
  );
}
