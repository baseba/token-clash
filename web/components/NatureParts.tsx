import { Show } from 'solid-js';
import { STAT_NAME, STAT_SHORT } from '../lib/format.ts';
import type { FighterView, StatKey } from '../lib/mon.ts';

type NatureHolder = Pick<FighterView, 'natureInfo'>;

export const natureClass = (fighter: NatureHolder, key: StatKey): string | null => (fighter.natureInfo?.up === key ? 'nat-up' : fighter.natureInfo?.down === key ? 'nat-down' : null);

export function NatureMark(props: { fighter: NatureHolder; stat: StatKey }) {
  return (
    <Show when={natureClass(props.fighter, props.stat)}>
      {(shift) =>
        shift() === 'nat-up' ? (
          <em class="nat-mark up" aria-label="sube por naturaleza">
            ▲
          </em>
        ) : (
          <em class="nat-mark down" aria-label="baja por naturaleza">
            ▼
          </em>
        )
      }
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
      {(nature) => (
        <span class="nature-tag" tabindex="0" data-tip={nature().up ? `Naturaleza ${nature().name}: +10 % ${STAT_NAME[nature().up!]}, −10 % ${STAT_NAME[nature().down!]}` : `Naturaleza ${nature().name}: no cambia ningún stat`}>
          {nature().name}
          <Show when={nature().up} fallback={<em>neutra</em>}>
            <em class="up">▲{STAT_SHORT[nature().up!]}</em>
            <em class="down">▼{STAT_SHORT[nature().down!]}</em>
          </Show>
        </span>
      )}
    </Show>
  );
}
