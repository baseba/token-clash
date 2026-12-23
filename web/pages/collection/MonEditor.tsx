import { createEffect, createMemo, createSignal, onCleanup, Show, untrack } from 'solid-js';
import { api } from '../../api/client.ts';
import { GenderMark } from '../../mon/GenderMark.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import { LoadingScreen } from '../../ui/LoadingScreen.tsx';
import { BallFrame } from '../../roster/PartyRow.tsx';
import { spriteReady } from '../../mon/sprites.ts';
import { creature } from '../../served.ts';
import { TypeChips } from '../../mon/TypeChips.tsx';
import { AbilityCards } from './AbilityCards.tsx';
import { natureLabel, type MonDetail, type SpeciesCard } from './collection.ts';
import { createMonEditor, type MonEditor } from './editor.ts';
import { EvTraining } from './EvTraining.tsx';
import { LookPicker, type ChangeLook } from './LookPicker.tsx';
import { LiveStats } from './LiveStats.tsx';
import { MovePicker } from './MoveTable.tsx';
import { NatureField } from './NatureGrid.tsx';

export interface PartyToggle {
  inParty: (uid: string) => boolean;
  toggle: (uid: string) => Promise<void>;
}

function SaveBar(props: { editor: MonEditor; party: PartyToggle }) {
  return (
    <div class={`save-bar${props.editor.dirty() ? ' dirty' : ''}`}>
      <span class="sb-status">{props.editor.dirty() ? '● Cambios sin guardar' : '✓ Todo guardado'}</span>
      <div class="row">
        <button type="button" class="btn" onClick={() => void props.party.toggle(props.editor.mon().uid)}>
          {props.party.inParty(props.editor.mon().uid) ? '− Quitar del equipo' : '+ Agregar al equipo'}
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
  card: (uid: string) => SpeciesCard | undefined;
  onLook: ChangeLook;
  onEditor: (handle: EditorHandle) => () => void;
}

function EditorView(props: { detail: MonDetail; host: EditorHost }) {
  const first = untrack(() => props.detail);
  const editor = createMonEditor(first, props.host.panel);
  createEffect(
    () => props.detail,
    (detail) => {
      if (detail !== first || untrack(editor.mon) !== first) editor.open(detail);
    },
  );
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
            <button type="button" class="mon-rename" data-tip="Ponerle apodo" aria-label={`Apodo para ${mon().name}`} onClick={() => void editor.rename()}>
              <Glyph name="pencil" />
            </button>
          </h2>
          <p class="muted small">
            {mon().name !== mon().speciesName ? `${mon().speciesName} · ` : ''}
            {`#${mon().dex} · Nv ${mon().level} · ${natureLabel(editor.nature())}`}
          </p>
          <TypeChips types={mon().types} />
          <Show when={props.host.card(mon().uid)}>{(card) => <LookPicker mon={card().unlocked.find((look) => look.uid === mon().uid) ?? card().shown} unlocked={card().unlocked} onChange={props.host.onLook} />}</Show>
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

async function loadDetail(uid: string): Promise<Loaded> {
  try {
    const { mon } = await api<{ mon: MonDetail }>(`/api/me/mons/${uid}`);
    await spriteReady(creature.spriteURL(mon));
    return { phase: 'ready', mon };
  } catch (failure) {
    return { phase: 'failed', message: (failure as Error).message };
  }
}

export interface Opened {
  uid: string;
}

export function MonEditorPanel(props: EditorHost & { opened: Opened }) {
  const [loaded, setLoaded] = createSignal<Loaded>({ phase: 'loading' });
  createEffect(
    () => props.opened,
    (opened) => {
      let current = true;
      void loadDetail(opened.uid).then((next) => current && setLoaded(next));
      return () => (current = false);
    },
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
    <Show when={ready()} fallback={<Show when={failure()} fallback={<LoadingScreen text="Cargando…" compact />}>{(message) => <p class="error">{message()}</p>}</Show>}>
      {(mon) => <EditorView detail={mon()} host={props} />}
    </Show>
  );
}
