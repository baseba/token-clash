import { For } from 'solid-js';
import { STAT_NAME } from '../../details/format.ts';
import type { StatKey } from '../../api/mon.ts';
import { statFormula } from '../../served.ts';
import { evLeftText, evPresets, sameSpread } from './collection.ts';
import type { MonEditor } from './editor.ts';

const { MAX_EV, MAX_EV_TOTAL } = statFormula;

function TrainingRow(props: { editor: MonEditor; stat: StatKey }) {
  const evs = () => props.editor.build().evs[props.stat];
  return (
    <div class="tr-row">
      <span>{STAT_NAME[props.stat]}</span>
      <input
        type="range"
        min="0"
        max={String(MAX_EV)}
        step="4"
        aria-label={`EVs de ${STAT_NAME[props.stat]}`}
        value={String(evs())}
        style={{ '--fill': `${(evs() / MAX_EV) * 100}%` }}
        onInput={(event) => {
          event.currentTarget.value = String(props.editor.setEv(props.stat, event.currentTarget.value));
        }}
      />
      <b class="tr-ev">{evs()}</b>
      <small class="tr-gain">{evs() >= 4 ? `+${Math.floor(evs() / 4)}` : ''}</small>
    </div>
  );
}

export function EvTraining(props: { editor: MonEditor }) {
  const presets = () => evPresets(props.editor.mon().speciesBase);
  const used = () => statFormula.evTotal(props.editor.build().evs);
  return (
    <div class="training">
      <p class="tr-intro">
        <b>IVs perfectos: </b>
        {'todos tus Pokémon pelean con el máximo, no hay que hacer nada. '}
        <b>EVs: </b>
        {`son ${MAX_EV_TOTAL} puntos de entrenamiento para repartir. Cada 4 puntos suben 1 ese stat, con un tope de ${MAX_EV} por stat (+${Math.floor(MAX_EV / 4)}). Lo más común es poner ${MAX_EV} en los dos stats que más usa y el resto en PS: prueba “Sugerido”.`}
      </p>
      <div class="tr-presets">
        <For each={presets()}>
          {(preset) => (
            <button type="button" class={`chip tr-preset${preset.star ? ' suggested' : ''}${sameSpread(props.editor.build().evs, preset.evs) ? ' on' : ''}`} data-tip={preset.note} onClick={() => props.editor.setEvs(preset.evs)}>
              {preset.star ? '★ ' : ''}
              {preset.label}
            </button>
          )}
        </For>
        <button type="button" class="chip tr-preset ghost" onClick={() => props.editor.clearEvs()}>
          Quitar todo
        </button>
      </div>
      <div class="tr-meter">
        <span class="tr-bar">
          <i style={{ width: `${(used() / MAX_EV_TOTAL) * 100}%` }} />
        </span>
        <span class={`tr-left${used() >= MAX_EV_TOTAL ? ' full' : ''}`}>{evLeftText(props.editor.build().evs)}</span>
      </div>
      <For each={statFormula.STAT_KEYS as StatKey[]}>{(stat) => <TrainingRow editor={props.editor} stat={stat} />}</For>
    </div>
  );
}
