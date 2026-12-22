import { createMemo, createSignal, onCleanup, Show } from 'solid-js';
import { api } from '../../api/client.ts';
import { GenderMark } from '../../mon/GenderMark.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import { LoadingScreen } from '../../ui/LoadingScreen.tsx';
import { BallFrame } from '../../roster/PartyRow.tsx';
import { TypeChips } from '../../mon/TypeChips.tsx';
import { AbilityCards } from './AbilityCards.tsx';
import { natureLabel, type MonDetail } from './collection.ts';
import { createMonEditor, type MonEditor } from './editor.ts';
import { EvTraining } from './EvTraining.tsx';
import { LookPicker, type LookChoice } from './LookPicker.tsx';
import { LiveStats } from './LiveStats.tsx';
import { MovePicker } from './MoveTable.tsx';
import { NatureField } from './NatureGrid.tsx';

export interface PartyToggle {
  inParty: () => boolean;
  toggle: () => Promise<void>;
}

function SaveBar(props: { editor: MonEditor; party: PartyToggle }) {
  return (
    <div class={`save-bar${props.editor.dirty() ? ' dirty' : ''}`}>
      <span class="sb-status">{props.editor.dirty() ? '● Cambios sin guardar' : '✓ Todo guardado'}</span>
      <div class="row">
        <button type="button" class="btn" onClick={() => void props.party.toggle()}>
          {props.party.inParty() ? '− Quitar del equipo' : '+ Agregar al equipo'}
        </button>
        <button type="button" class="btn" disabled={!props.editor.dirty()} onClick={() => props.editor.discard()}>
          Descartar
        </button>
        <button type="button" class="btn primary" disabled={!props.editor.dirty() || props.editor.saving()} onClick={() => void props.editor.save()}>
          Guardar cambios
        </button>
      </div>
    </div>
  );
}

export interface EditorHandle {
  dirty: () => boolean;
  discard: () => void;
}

interface EditorHost {
  panel: () => HTMLElement | undefined;
  party: PartyToggle;
  looks: LookChoice;
  onEditor: (handle: EditorHandle) => () => void;
}

function EditorView(props: { detail: MonDetail; host: EditorHost }) {
  const editor = createMonEditor(props.detail, props.host.panel);
  onCleanup(props.host.onEditor({ dirty: editor.dirty, discard: editor.discard }));
  const mon = () => editor.mon();
  return (
    <>
      <div class="panel-grid">
        <aside class="panel-side">
          <BallFrame mon={mon()} size="lg" />
          <h2>
            <Show when={mon().shiny}>
              <Glyph name="sparkle" label="Shiny" />{' '}
            </Show>
            {mon().name} <GenderMark gender={mon().gender} />
          </h2>
          <p class="muted small">
            {mon().name !== mon().speciesName ? `${mon().speciesName} · ` : ''}
            {`#${mon().dex} · Nv ${mon().level} · ${natureLabel(editor.nature())}`}
          </p>
          <TypeChips types={mon().types} />
          <LookPicker uid={mon().uid} looks={props.host.looks} />
          <LiveStats editor={editor} />
        </aside>
        <div class="panel-main">
          <h3>Habilidad</h3>
          <AbilityCards editor={editor} />
          <h3>
            Naturaleza<span class="muted"> · sube un stat un 10 % y baja otro · ★ recomendadas</span>
          </h3>
          <NatureField editor={editor} />
          <h3>
            Entrenamiento<span class="muted"> · reparte sus EVs</span>
          </h3>
          <EvTraining editor={editor} />
          <h3>
            Movimientos<span class="muted">{` · elige hasta ${mon().maxMoves}`}</span>
          </h3>
          <MovePicker editor={editor} />
        </div>
      </div>
      <SaveBar editor={editor} party={props.host.party} />
    </>
  );
}

type Loaded = { phase: 'loading' } | { phase: 'failed'; message: string } | { phase: 'ready'; mon: MonDetail };

export function MonEditorPanel(props: EditorHost & { uid: string }) {
  const [loaded, setLoaded] = createSignal<Loaded>({ phase: 'loading' });
  let alive = true;
  onCleanup(() => (alive = false));
  api<{ mon: MonDetail }>(`/api/me/mons/${props.uid}`).then(
    ({ mon }) => alive && setLoaded({ phase: 'ready', mon }),
    (failure: Error) => alive && setLoaded({ phase: 'failed', message: failure.message }),
  );
  const ready = createMemo(() => {
    const shown = loaded();
    return shown.phase === 'ready' ? shown.mon : undefined;
  });
  const failure = createMemo(() => {
    const shown = loaded();
    return shown.phase === 'failed' ? shown.message : undefined;
  });
  return (
    <Show when={ready()} keyed fallback={<Show when={failure()} fallback={<LoadingScreen text="Cargando…" compact />}>{(message) => <p class="error">{message()}</p>}</Show>}>
      {(mon) => <EditorView detail={mon} host={props} />}
    </Show>
  );
}
