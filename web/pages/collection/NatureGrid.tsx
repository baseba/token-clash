import { For, Show } from 'solid-js';
import { STAT_NAME, STAT_SHORT } from '../../details/format.ts';
import type { NatureInfo, StatKey } from '../../api/mon.ts';
import { NATURE_STATS, natureAt, natureLabel, statsWith, suggestedNature } from './collection.ts';
import type { MonEditor } from './editor.ts';

function NatureCell(props: { editor: MonEditor; option: NatureInfo; neutral: boolean }) {
  const suggested = () => suggestedNature(props.editor.mon().speciesBase, props.option.key);
  const on = () => props.editor.build().nature === props.option.key;
  return (
    <button
      type="button"
      role="radio"
      class={`ng-cell${props.neutral ? ' neutral' : ''}${suggested() ? ' suggested' : ''}${on() ? ' on' : ''}`}
      aria-label={`${natureLabel(props.option)}${suggested() ? ', recomendada' : ''}`}
      aria-checked={on() ? 'true' : 'false'}
      data-tip={`${natureLabel(props.option)}${suggested() ? ' · recomendada para este Pokémon' : ''}`}
      onClick={() => props.editor.pickNature(props.option.key)}
    >
      <Show when={suggested()}>
        <i class="ng-star" aria-hidden="true">
          ★
        </i>
      </Show>
      <span>{props.option.name}</span>
      <Show when={props.option.key === props.editor.mon().savedNature}>
        <i class="ng-saved" title="La de tu save" />
      </Show>
    </button>
  );
}

function NatureEffect(props: { editor: MonEditor; stat: StatKey; word: string; up: boolean }) {
  const value = (nature: string) => statsWith(props.editor.mon(), nature, props.editor.mon().ivs, props.editor.build().evs)[props.stat];
  return (
    <div class={`nc-effect ${props.up ? 'stat-up' : 'stat-down'}`}>
      <span>
        {props.up ? '▲' : '▼'} {STAT_NAME[props.stat]} {props.word}
      </span>
      <b>{`${value(props.editor.saved().nature)} → ${value(props.editor.build().nature)}`}</b>
    </div>
  );
}

function NatureNote(props: { editor: MonEditor }) {
  const picked = () => props.editor.nature();
  const savedNature = () => props.editor.mon().natureOptions.find((option) => option.key === props.editor.mon().savedNature) ?? null;
  const shifted = () => {
    const shown = picked();
    return shown.up === null ? null : shown;
  };
  const savedElsewhere = () => {
    const saved = savedNature();
    return saved && saved.key !== picked().key ? saved : undefined;
  };
  const kicker = () => (picked().key === props.editor.mon().savedNature ? 'La de tu save' : picked().key === props.editor.saved().nature ? 'La que tiene ahora' : 'Vista previa');
  return (
    <div class="nature-card" aria-live="polite">
      <small class="nc-kicker">{kicker()}</small>
      <b class="nc-name">{picked().name}</b>
      <Show when={shifted()} fallback={<p class="muted small">Neutra: ningún stat cambia.</p>}>
        {(shift) => (
          <>
            <NatureEffect editor={props.editor} stat={shift().up} word="+10 %" up />
            <NatureEffect editor={props.editor} stat={shift().down} word="−10 %" up={false} />
          </>
        )}
      </Show>
      <Show when={savedElsewhere()}>
        {(saved) => (
          <button type="button" class="btn sm ghost nc-reset" onClick={() => props.editor.pickNature(saved().key)}>
            {`Volver a ${saved().name}, la de tu save`}
          </button>
        )}
      </Show>
    </div>
  );
}

export function NatureField(props: { editor: MonEditor }) {
  return (
    <div class="nature-field">
      <div class="nature-grid" role="radiogroup" aria-label="Naturaleza: la fila sube un stat y la columna baja otro">
        <span class="ng-corner" aria-hidden="true">
          <small>▲ sube</small>
          <small>baja ▼</small>
        </span>
        <For each={NATURE_STATS}>
          {(down) => (
            <span class="ng-head down" aria-hidden="true">
              {STAT_SHORT[down]}
            </span>
          )}
        </For>
        <For each={NATURE_STATS}>
          {(up) => (
            <>
              <span class="ng-head up" aria-hidden="true">
                {STAT_SHORT[up]}
              </span>
              <For each={NATURE_STATS}>
                {(down) => (
                  <Show when={natureAt(props.editor.mon().natureOptions, up, down)}>
                    {(option) => <NatureCell editor={props.editor} option={option()} neutral={up === down} />}
                  </Show>
                )}
              </For>
            </>
          )}
        </For>
      </div>
      <NatureNote editor={props.editor} />
    </div>
  );
}
