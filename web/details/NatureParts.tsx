import { Show } from 'solid-js';
import { STAT_NAME, STAT_SHORT } from './format.ts';
import type { FighterView, StatKey } from '../api/mon.ts';

type NatureHolder = Pick<FighterView, 'natureInfo'>;

export const natureClass = (fighter: NatureHolder, key: StatKey): string | null => (fighter.natureInfo?.up === key ? 'nat-up' : fighter.natureInfo?.down === key ? 'nat-down' : null);

export function NatureMark(props: { fighter: NatureHolder; stat: StatKey }) {
  return (
    <Show when={natureClass(props.fighter, props.stat)}>
      {(shift) => (
        <em class={shift() === 'nat-up' ? 'nat-mark up' : 'nat-mark down'} aria-label={shift() === 'nat-up' ? 'sube por naturaleza' : 'baja por naturaleza'}>
          {shift() === 'nat-up' ? '▲' : '▼'}
        </em>
      )}
    </Show>
  );
}

export function EvGain(props: { fighter: Pick<FighterView, 'evs'>; stat: StatKey }) {
  const evs = () => props.fighter.evs?.[props.stat] ?? 0;
  return (
    <Show when={evs() >= 4}>
      <small class="ev-gain" data-tip={`${evs()} EVs: ya incluidos en el número`}>
        (+{Math.floor(evs() / 4)})
      </small>
    </Show>
  );
}

export function NatureTag(props: { fighter: NatureHolder }) {
  return (
    <Show when={props.fighter.natureInfo}>
      {(nature) => {
        const shifted = () => {
          const shown = nature();
          return shown.up === null ? null : shown;
        };
        const tip = () => {
          const shown = nature();
          return shown.up === null ? `Naturaleza ${shown.name}: no cambia ningún stat` : `Naturaleza ${shown.name}: +10 % ${STAT_NAME[shown.up]}, −10 % ${STAT_NAME[shown.down]}`;
        };
        return (
          <span class="nature-tag" tabindex="0" data-tip={tip()}>
            {nature().name}
            <Show when={shifted()} fallback={<em>neutra</em>}>
              {(shift) => (
                <>
                  <em class="up">▲{STAT_SHORT[shift().up]}</em>
                  <em class="down">▼{STAT_SHORT[shift().down]}</em>
                </>
              )}
            </Show>
          </span>
        );
      }}
    </Show>
  );
}
