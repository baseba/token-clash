import { createMemo, createSignal, flush, onSettled, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useBeforeLeave, useLocation, useNavigate } from '@solidjs/router';
import { api } from '../../api/client.ts';
import { POKETOKENBAR_ANCHOR } from '../../auth/HackerGuide.tsx';
import { UpdateSavePanel } from '../../auth/UpdateSavePanel.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import { LoadingScreen, loadingTextFor } from '../../ui/LoadingScreen.tsx';
import { PARTY_SIZE } from '../../lib/battle.ts';
import { compact } from '../../lib/format.ts';
import { music } from '../../state/audio.ts';
import { canSignInElsewhere, loadMe, me, setMe, signedOut, type Me, type RosterMon } from '../../auth/session.ts';
import { toast } from '../../state/toast.ts';
import { CollectionGrid } from './CollectionGrid.tsx';
import { addToParty, COLLECTION_PATH, moveSlot, partyOf, swapNote, UNSAVED_MSG } from './collection.ts';
import { playClass } from '../../lib/play-class.ts';
import { MonEditorPanel, type EditorHandle } from './MonEditor.tsx';
import { PartyBoard } from './PartyBoard.tsx';
import { PokeTokenBarGen9Card } from './PokeTokenBarGen9Card.tsx';

const TITLE = 'Colección · Token Clash';
const LOADING_TEXT = loadingTextFor(COLLECTION_PATH);
const POKETOKENBAR_HASH = `#${POKETOKENBAR_ANCHOR}`;

function ToolButton(props: { icon: string; label: string; note: string; expanded: boolean; onClick: () => void }) {
  return (
    <button type="button" class="tool-btn" aria-expanded={props.expanded ? 'true' : 'false'} onClick={() => props.onClick()}>
      <span class="tool-icon" aria-hidden="true">
        <Glyph name={props.icon} />
      </span>
      <span class="tool-text">
        <b>{props.label}</b>
        <small>{props.note}</small>
      </span>
    </button>
  );
}

function PageHead(props: { user: Me; gen9: boolean; reimport: boolean; onGen9: () => void; onReimport: () => void }) {
  return (
    <div class="coll-page-head">
      <div>
        <h1>Colección</h1>
        <div class="row">
          <span class="chip">
            <Glyph name="ball" />
            {` ${props.user.rosterSize} Pokémon`}
          </span>
          <span class="chip">
            <Glyph name="sparkle" />
            {` ${props.user.shinies} shiny`}
          </span>
          <span class="chip" tabindex="0" data-tip="Tokens totales según PokeTokenBar">
            <Glyph name="coin" />
            {` ${compact(props.user.totalTokens)} tokens`}
          </span>
        </div>
      </div>
      <div class="tools">
        <ToolButton icon="sparkle" label="PokeTokenBar 6.ª a 9.ª" note="Cría Kalos a Paldea" expanded={props.gen9} onClick={props.onGen9} />
        <ToolButton icon="download" label="Actualizar save" note="Sube uno más nuevo" expanded={props.reimport} onClick={props.onReimport} />
      </div>
    </div>
  );
}

function SheetBar(props: { user: Me; selected: string | null; onBack: () => void; onSelect: (uid: string) => void; onLead: (from: number) => void }) {
  const at = () => (props.selected ? props.user.team.indexOf(props.selected) : -1);
  const mon = () => props.user.roster.find((candidate) => candidate.uid === props.selected);
  return (
    <div class="mon-sheet-bar">
      <button type="button" class="btn sm ghost sheet-back" onClick={() => props.onBack()}>
        ← Volver
      </button>
      <b class="sheet-title">{mon()?.name ?? ''}</b>
      <Show when={at() >= 0} fallback={<span />}>
        <div class="sheet-pager" role="group" aria-label="Tu equipo">
          <button type="button" class="btn sm ghost" aria-label="Anterior del equipo" disabled={at() === 0} onClick={() => props.onSelect(props.user.team[at() - 1])}>
            ‹
          </button>
          <span>{`${at() + 1} de ${props.user.team.length}`}</span>
          <button type="button" class="btn sm ghost" aria-label="Siguiente del equipo" disabled={at() === props.user.team.length - 1} onClick={() => props.onSelect(props.user.team[at() + 1])}>
            ›
          </button>
        </div>
      </Show>
      <Show when={at() > 0}>
        <button type="button" class="btn sm sheet-lead" onClick={() => props.onLead(at())}>
          <Glyph name="crown" /> Hacer líder · sale primero a pelear
        </button>
      </Show>
    </div>
  );
}

interface Opened {
  uid: string;
}

type Tool = 'gen9' | 'reimport';

function Collection(props: { user: Me }) {
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(untrack(() => location.search));
  const firstPick = untrack(() => params.get('p') || props.user.team[0] || props.user.roster[0]?.uid || null);
  const pick = () => new URLSearchParams(location.search).get('p');
  const [opened, setOpened] = createSignal<Opened | null>((previous) => {
    const uid = pick();
    if (uid) return uid === previous?.uid ? previous : { uid };
    if (previous !== undefined) return previous;
    return firstPick ? { uid: firstPick } : null;
  });
  const sheetOpen = () => Boolean(pick());
  const [pop, setPop] = createSignal<string | null>(null);
  const [openTools, setOpenTools] = createSignal<ReadonlySet<Tool>>((previous) => {
    const open = previous ?? new Set<Tool>();
    return location.hash === POKETOKENBAR_HASH && !open.has('gen9') ? new Set<Tool>([...open, 'gen9']) : open;
  });
  const toggleTool = (tool: Tool) =>
    setOpenTools((open) => {
      const next = new Set(open);
      if (!next.delete(tool)) next.add(tool);
      return next;
    });
  const selected = () => opened()?.uid ?? null;
  const party = createMemo(() => partyOf(props.user.roster, props.user.team));
  const idleEditor: EditorHandle = { dirty: () => false, discard: () => undefined };
  let partyRow: HTMLElement | undefined;
  let panel: HTMLElement | undefined;
  let editorHandle: EditorHandle = idleEditor;
  const dirty = () => editorHandle.dirty();
  function discardConfirmed(): boolean {
    if (!dirty()) return true;
    if (!window.confirm(UNSAVED_MSG)) return false;
    editorHandle.discard();
    flush();
    return true;
  }

  const spriteOf = (uid: string) => props.user.roster.find((mon) => mon.uid === uid)?.sprite;
  const cry = (sprite: string | undefined) => sprite && music.sfx('cry', { sprite });
  const arrivalCry = untrack(() => (firstPick && params.get('p') ? spriteOf(firstPick) : undefined));

  async function setParty(ids: string[], added: string | null = null) {
    try {
      setMe((await api<{ me: Me }>('/api/me', { method: 'PUT', body: { team: ids } })).me);
      setPop(added);
    } catch (failure) {
      toast((failure as Error).message);
    }
  }

  async function toggle(uid: string) {
    const user = props.user;
    const ids = user.team.slice();
    const at = ids.indexOf(uid);
    if (at >= 0) {
      if (ids.length === 1) return toast('Tu equipo necesita al menos un Pokémon.');
      ids.splice(at, 1);
      return setParty(ids);
    }
    const added = addToParty(user.roster, ids, uid);
    const picked = user.roster.find((mon) => mon.uid === uid);
    if (added.swapped && picked) {
      toast(swapNote(added.swapped, picked));
      return setParty(added.ids, uid);
    }
    if (ids.length >= PARTY_SIZE) {
      playClass(partyRow, 'shake');
      return toast(`Tu equipo ya tiene ${PARTY_SIZE}: quita uno primero.`);
    }
    return setParty(added.ids, uid);
  }

  const move = (from: number, to: number) => setParty(moveSlot(props.user.team, from, to));

  function select(uid: string) {
    if (!discardConfirmed()) return;
    cry(spriteOf(uid));
    setOpened({ uid });
    navigate(`${COLLECTION_PATH}?p=${uid}`, { replace: true, scroll: false });
  }

  function closeSheet() {
    if (!discardConfirmed()) return;
    navigate(COLLECTION_PATH, { replace: true, scroll: false });
  }

  async function rename(mon: RosterMon) {
    const name = window.prompt(`Apodo para ${mon.speciesName} (vacío para quitarlo)`, mon.nickname || '');
    if (name === null) return;
    try {
      setMe((await api<{ me: Me }>('/api/me', { method: 'PUT', body: { nickname: { id: mon.uid, name } } })).me);
    } catch (failure) {
      toast((failure as Error).message);
    }
  }

  function reloadAfterImport() {
    setOpenTools((open) => new Set([...open].filter((tool) => tool !== 'reimport')));
    const current = selected();
    const uid = current && props.user.roster.some((mon) => mon.uid === current) ? current : props.user.team[0] || props.user.roster[0]?.uid || null;
    setOpened(uid ? { uid } : null);
  }

  useBeforeLeave((event) => {
    if (event.defaultPrevented) return;
    if (typeof event.to === 'string') {
      const next = new URL(event.to, window.location.href);
      const nextPick = next.searchParams.get('p');
      if (next.pathname === COLLECTION_PATH && (!nextPick || nextPick === untrack(selected))) return;
    }
    if (!discardConfirmed()) event.preventDefault();
  });
  onSettled(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    cry(arrivalCry);
    return () => window.removeEventListener('beforeunload', warn);
  });

  return (
    <>
      <PageHead user={props.user} gen9={openTools().has('gen9')} reimport={openTools().has('reimport')} onGen9={() => toggleTool('gen9')} onReimport={() => toggleTool('reimport')} />
      <div class="reimport" hidden={!openTools().has('reimport')}>
        <UpdateSavePanel onDone={reloadAfterImport} />
      </div>
      <div class="reimport" id={POKETOKENBAR_ANCHOR} hidden={!openTools().has('gen9')}>
        <PokeTokenBarGen9Card />
      </div>
      <PartyBoard party={party()} actions={{ selected, pop, select, move, remove: toggle }} ref={(el) => (partyRow = el)} />
      <div class={`mon-sheet${sheetOpen() ? ' is-open' : ''}`}>
        <SheetBar user={props.user} selected={selected()} onBack={closeSheet} onSelect={select} onLead={(from) => void move(from, 0)} />
        <section class="mon-panel" ref={(el) => (panel = el)}>
          <Show when={opened()} keyed fallback={<p class="muted">Elige un Pokémon para ver sus movimientos.</p>}>
            {(shown) => (
              <MonEditorPanel
                uid={shown.uid}
                panel={() => panel}
                party={{ inParty: () => props.user.team.includes(shown.uid), toggle: () => toggle(shown.uid) }}
                onEditor={(handle) => {
                  editorHandle = handle;
                  return () => {
                    if (editorHandle === handle) editorHandle = idleEditor;
                  };
                }}
              />
            )}
          </Show>
        </section>
      </div>
      <CollectionGrid roster={props.user.roster} team={props.user.team} actions={{ selected, select, toggle, rename }} />
      <Show when={!canSignInElsewhere(props.user)}>
        <section>
          <p class="muted small">
            {'Tu cuenta solo vive en este navegador. '}
            <a href="/perfil#cuenta" data-link="">
              Agrega una contraseña
            </a>
            {' para jugar con el mismo save desde otro dispositivo.'}
          </p>
        </section>
      </Show>
    </>
  );
}

function GoHome() {
  useNavigate()('/', { replace: true });
  return null;
}

export function CollectionPage(): JSX.Element {
  document.title = TITLE;
  void loadMe();
  return (
    <Show
      when={me()}
      fallback={
        <Show when={signedOut()} fallback={<LoadingScreen text={LOADING_TEXT} />}>
          <GoHome />
        </Show>
      }
    >
      {(user) => <Collection user={user()} />}
    </Show>
  );
}
