import { createSignal, For, Show } from 'solid-js';
import type { Gender } from '../../api/mon.ts';
import { TypeChips } from '../../mon/TypeChips.tsx';
import { creature } from '../../served.ts';
import { spritesReady } from '../../state/sprites.ts';
import { plural } from '../../lib/format.ts';
import { DEX_STATS, dexNumber, genderText, type PokedexEntry, type RegionalForm } from './pokedex.ts';
import { DexPic, ShinySwitch, type ShinyView } from './ShinySwitch.tsx';

const STAT_BAR_MAX = 200;

const measure = (amount: number | null, unit: string) => (amount != null ? `${amount.toLocaleString('es')} ${unit}` : '—');

function EvolutionLine(props: { entry: PokedexEntry; byId: Map<number, PokedexEntry>; shiny: ShinyView; onOpen: (id: number) => void }) {
  const stages = [...new Set(props.entry.family.map((member) => member.stage))];
  return (
    <>
      <h3>Línea evolutiva</h3>
      <div class="dex-family">
        <For each={stages}>
          {(stage, index) => (
            <>
              <Show when={index() > 0}>
                <span class="dex-arrow" aria-hidden="true">
                  →
                </span>
              </Show>
              <div class="dex-stage-group">
                <For each={props.entry.family.filter((member) => member.stage === stage)}>
                  {(member) => (
                    <Show
                      when={member.name}
                      fallback={
                        <div class="dex-fam is-unknown">
                          <div class="dex-ball small" />
                          <small>???</small>
                        </div>
                      }
                    >
                      <button
                        type="button"
                        class={`dex-fam${member.id === props.entry.id ? ' is-current' : ''}`}
                        onClick={member.id === props.entry.id ? undefined : () => props.onOpen(member.id)}
                      >
                        <DexPic sprite={String(member.id)} shiny={props.shiny.shows(props.byId.get(member.id))} class="dex-fam-pic" />
                        <small>{member.name}</small>
                      </button>
                    </Show>
                  )}
                </For>
              </div>
            </>
          )}
        </For>
      </div>
    </>
  );
}

function FormPicker(props: { varieties: RegionalForm[]; selected: RegionalForm; shiny: boolean; onSelect: (variety: RegionalForm) => void }) {
  return (
    <div class="dex-forms" role="group" aria-label="Formas regionales">
      <For each={props.varieties}>
        {(variety) => (
          <button type="button" class="dex-form" aria-pressed={variety.id === props.selected.id ? 'true' : 'false'} onClick={() => props.onSelect(variety)}>
            <DexPic sprite={variety.sprite} shiny={props.shiny} class="dex-fam-pic" />
            <small>{variety.name}</small>
          </button>
        )}
      </For>
    </div>
  );
}

export function DexDetail(props: { entry: PokedexEntry; byId: Map<number, PokedexEntry>; shiny: ShinyView; onOpen: (id: number) => void; onClose: () => void }) {
  const total = () => props.entry.stats.reduce((sum, stat) => sum + stat, 0);
  const regular = (): RegionalForm => ({ id: props.entry.id, name: props.entry.name, types: props.entry.types, sprite: String(props.entry.id) });
  const varieties = () => [regular(), ...props.entry.forms];
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const selected = () => varieties().find((variety) => variety.id === selectedId()) ?? regular();
  const [female, setFemale] = createSignal(false);
  const femaleDrawn = () => spritesReady() && creature.hasFemaleSprite(selected().sprite);
  const gender = (): Gender | null => (female() && femaleDrawn() ? 'female' : null);
  return (
    <div class="dex-detail">
      <button class="dex-close" type="button" aria-label="Cerrar" onClick={() => props.onClose()}>
        ✕
      </button>
      <div class="dex-detail-top">
        <span class="dex-num">{dexNumber(props.entry.id)}</span>
        <h2>{selected().name}</h2>
        <Show when={props.entry.genus}>
          <span class="dex-genus">{props.entry.genus}</span>
        </Show>
        <TypeChips types={selected().types} />
      </div>
      <div class={`dex-stage${props.shiny.shows(props.entry) ? ' is-shiny' : ''}`}>
        <DexPic sprite={selected().sprite} shiny={props.shiny.shows(props.entry)} gender={gender()} class="dex-big" />
      </div>
      <Show when={props.entry.forms.length}>
        <FormPicker varieties={varieties()} selected={selected()} shiny={props.shiny.shows(props.entry)} onSelect={(variety) => setSelectedId(variety.id)} />
      </Show>
      <div class="row center">
        <ShinySwitch entry={props.entry} shiny={props.shiny} />
        <span class="muted small">{props.entry.shiny ? 'Ver shiny' : 'Aún no lo tienes shiny'}</span>
      </div>
      <Show when={femaleDrawn()}>
        <div class="row center">
          <label class="toggle-switch">
            <input type="checkbox" role="switch" checked={female()} aria-label={`Ver a ${selected().name} hembra`} onChange={(event) => setFemale(event.currentTarget.checked)} />
            <span class="toggle-track" aria-hidden="true">
              <i />
            </span>
            <span class="toggle-switch-label">♀</span>
          </label>
          <span class="muted small">Ver hembra</span>
        </div>
      </Show>
      <Show when={props.entry.entry}>
        <blockquote class="dex-entry">{props.entry.entry}</blockquote>
      </Show>
      <dl class="dex-facts">
        <div>
          <dt>Altura</dt>
          <dd>{measure(props.entry.height, 'm')}</dd>
        </div>
        <div>
          <dt>Peso</dt>
          <dd>{measure(props.entry.weight, 'kg')}</dd>
        </div>
        <div>
          <dt>Género</dt>
          <dd>{genderText(props.entry.genderRate)}</dd>
        </div>
        <div class="wide">
          <dt>Habilidades</dt>
          <dd>
            <For each={props.entry.abilities}>
              {(ability, index) => (
                <>
                  {index() > 0 ? ' · ' : ''}
                  {ability.name}
                  <Show when={ability.hidden}>
                    <small class="muted"> (oculta)</small>
                  </Show>
                </>
              )}
            </For>
          </dd>
        </div>
      </dl>
      <p class="dex-owned">
        {props.entry.owned
          ? `Tienes ${plural(props.entry.owned, 'ejemplar', 'ejemplares')} · ${props.entry.levels.map((level) => `Nv ${level}`).join(', ')}`
          : 'Registrado porque uno de tus Pokémon evolucionó de esta especie.'}
      </p>
      <h3>Stats base</h3>
      <div class="stat-bars">
        <For each={props.entry.stats}>
          {(stat, index) => (
            <div class="stat-row">
              <span>{DEX_STATS[index()]}</span>
              <b>{stat}</b>
              <i style={{ width: `${Math.min(100, (stat / STAT_BAR_MAX) * 100)}%` }} />
            </div>
          )}
        </For>
        <div class="stat-row total">
          <span>Total</span>
          <b>{total()}</b>
          <span />
        </div>
      </div>
      <Show when={props.entry.family.length > 1}>
        <EvolutionLine entry={props.entry} byId={props.byId} shiny={props.shiny} onOpen={props.onOpen} />
      </Show>
    </div>
  );
}
