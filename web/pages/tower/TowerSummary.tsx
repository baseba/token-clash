import { For, Show } from 'solid-js';
import { Glyph } from '../../components/Glyph.tsx';
import { BallFrame } from '../../components/PartyRow.tsx';
import { SayBox } from '../../components/SayBox.tsx';
import { AI_LABEL } from '../../lib/battle.ts';
import { reducedMotion } from '../../lib/motion.ts';
import { lengthLabel, pointsText, type TowerRecord } from '../stats/stats.ts';
import { TowerStatsCard } from '../stats/TowerStats.tsx';
import { NEW_CLIMB_PATH, type TowerRun } from './tower.ts';

function summaryTitle(last: TowerRun): string {
  if (last.status === 'cleared') return 'Salón de la Fama';
  return last.status === 'lost' ? `Caíste en el piso ${last.floor}` : `Abandonaste en el piso ${last.floor}`;
}

function summaryDetail(last: TowerRun): string {
  const rival = last.lastResult?.rival;
  const beaten = last.status === 'cleared' && rival ? `Venciste a ${rival.title} ${rival.name}` : null;
  const lostTo = last.status === 'lost' && last.current?.foe ? `contra ${last.current.foe.title} ${last.current.foe.name}` : null;
  return [beaten ?? lostTo, AI_LABEL[last.difficulty], lengthLabel(last.length)].filter(Boolean).join(' · ');
}

const SUMMARY_ICON: Partial<Record<TowerRun['status'], string>> = { cleared: 'crown', lost: 'skull' };

function ClimbSummary(props: { last: TowerRun }) {
  const won = () => props.last.status === 'cleared';
  const rival = () => (won() ? props.last.lastResult?.rival : null);
  return (
    <div class={`card tw-end ${props.last.status}`}>
      <Show when={won() && !reducedMotion()}>
        <div class="pz-confetti" aria-hidden="true" />
      </Show>
      <Glyph name={SUMMARY_ICON[props.last.status] ?? 'flag'} />
      <h2>{summaryTitle(props.last)}</h2>
      <small class="muted">{summaryDetail(props.last)}</small>
      <div class="tw-fame">
        <For each={props.last.party}>
          {(mon) => (
            <span class="tw-fame-mon" data-tip={`${mon.name} · Nv ${mon.level}`}>
              <BallFrame mon={mon} />
              <small>{`Nv ${mon.level}`}</small>
            </span>
          )}
        </For>
      </div>
      <Show when={rival()?.lose ? rival() : null}>{(beaten) => <SayBox speaker={`${beaten().title} ${beaten().name}`} text={beaten().lose} mini={beaten().key} />}</Show>
      <span class="chip">
        <Glyph name="trophy" />
        {` ${pointsText(props.last.points ?? 0)} · ${props.last.cleared} ${props.last.cleared === 1 ? 'piso superado' : 'pisos superados'}`}
      </span>
    </div>
  );
}

export function TowerSummary(props: { last: TowerRun; records: TowerRecord[] }) {
  return (
    <section class="tw-narrow tw-summary">
      <ClimbSummary last={props.last} />
      <a class="btn primary block" href={NEW_CLIMB_PATH} data-link="">
        <Glyph name="flag" /> Otra subida
      </a>
      <TowerStatsCard records={props.records} />
    </section>
  );
}
