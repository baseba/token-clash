import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { Gender } from '../../api/mon.ts';
import type { RosterMon } from '../../auth/session.ts';
import { Sprite } from '../../mon/Sprite.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import { formLooks, hasBothColors, otherColor, otherGender, type FormLook, type LookChange } from './collection.ts';

export type ChangeLook = (change: LookChange) => Promise<void>;

interface Looks {
  mon: RosterMon;
  unlocked: readonly RosterMon[];
  onChange: ChangeLook;
}

function LookSwitch(props: { on: boolean; change: LookChange | null; label: string; tip: string; onChange: ChangeLook; children: JSX.Element }) {
  return (
    <label class={`toggle-switch${props.change ? '' : ' is-off'}`} data-tip={props.tip} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
      <input type="checkbox" role="switch" checked={props.on} disabled={!props.change} aria-label={props.label} onChange={() => props.change && void props.onChange(props.change)} />
      <span class="toggle-track" aria-hidden="true">
        <i />
      </span>
      <span class="toggle-switch-label">{props.children}</span>
    </label>
  );
}

export function GenderToggle(props: { gender: Gender | null | undefined; name: string; onToggle: () => void }) {
  const female = () => props.gender === 'female';
  return (
    <button
      type="button"
      class="gender-toggle"
      data-tip="Cambiar género"
      aria-label={`Género de ${props.name}: ${female() ? 'hembra' : 'macho'}`}
      onClick={(event) => {
        event.stopPropagation();
        props.onToggle();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <span class={`gender-male${female() ? '' : ' on'}`} aria-hidden="true">
        ♂
      </span>
      <span class={`gender-female${female() ? ' on' : ''}`} aria-hidden="true">
        ♀
      </span>
    </button>
  );
}

export function LookSwitches(props: Looks) {
  const color = () => otherColor(props.mon, props.unlocked);
  const gender = () => otherGender(props.mon, props.unlocked);
  return (
    <>
      <Show when={hasBothColors(props.unlocked)}>
        <LookSwitch on={props.mon.shiny} change={color()} label={`${props.mon.speciesName} shiny`} tip={color() ? 'Shiny' : 'Esta variante la tienes en un solo color'} onChange={props.onChange}>
          <Glyph name="sparkle" />
        </LookSwitch>
      </Show>
      <Show when={gender()}>
        {(change) => <GenderToggle gender={props.mon.gender} name={props.mon.speciesName} onToggle={() => void props.onChange(change())} />}
      </Show>
    </>
  );
}

export function LookPicker(props: Looks) {
  const forms = () => formLooks(props.mon, props.unlocked);
  return (
    <Show when={forms().length > 1 || props.unlocked.length > 1}>
      <div class="look-picker" role="group" aria-label="Variantes">
        <div class="look-head">
          <h3>{forms().length > 1 ? `Variantes · ${forms().length}` : 'Aspecto'}</h3>
          <LookSwitches mon={props.mon} unlocked={props.unlocked} onChange={props.onChange} />
        </div>
        <Show when={forms().length > 1}>
          <div class="look-options">
            <For each={forms()} keyed={(form: FormLook) => form.id}>
              {(form) => (
                <button type="button" class={`look-option${form().id === props.mon.speciesId ? ' on' : ''}`} data-sfx="none" aria-label={form().name} aria-pressed={form().id === props.mon.speciesId ? 'true' : 'false'} onClick={() => form().id !== props.mon.speciesId && void props.onChange(form().change)}>
                  <Sprite mon={form().preview} fit={false} />
                  <small>{form().name}</small>
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>
    </Show>
  );
}
