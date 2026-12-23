import { createMemo, createSignal, flush, onSettled, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useBeforeLeave, useLocation, useNavigate } from '@solidjs/router';
import { api } from '../../api/client.ts';
import { UpdateSavePanel } from '../../auth/UpdateSavePanel.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import { LoadingScreen, loadingTextFor } from '../../ui/LoadingScreen.tsx';
import { PARTY_SIZE } from '../../lib/battle.ts';
import { compact } from '../../lib/format.ts';
import { music } from '../../state/audio.ts';
import { canSignInElsewhere, loadMe, me, setMe, signedOut, type Me, type RosterMon } from '../../auth/session.ts';
import { creature } from '../../served.ts';
import { spriteReady } from '../../mon/sprites.ts';
import { toast } from '../../state/toast.ts';
import { CollectionGrid } from './CollectionGrid.tsx';
import { NO_ROSTER_FILTER, type RosterFilter, type RosterFilterUpdate } from './RosterFilters.tsx';
import { addToParty, allShiny, COLLECTION_PATH, filteredCards, formLooks, moveSlot, partyOf, speciesCards, swapNote, UNSAVED_MSG, type LookChange, type SpeciesCard } from './collection.ts';
import { playClass } from '../../lib/play-class.ts';
import { MonEditorPanel, type EditorHandle, type Opened } from './MonEditor.tsx';
import { PartyBoard } from './PartyBoard.tsx';
import { HELP_LINKS, HELP_SECTIONS } from '../../lib/help.ts';

const TITLE = 'Colección · Token Clash';
const LOADING_TEXT = loadingTextFor(COLLECTION_PATH);
const POKETOKENBAR_HASH = `#${HELP_SECTIONS.pokeTokenBar}`;

function ToolText(props: { icon: string; label: string; note: string }) {
  return (
    <>
      <span class="tool-icon" aria-hidden="true">
        <Glyph name={props.icon} />
      </span>
      <span class="tool-text">
        <b>{props.label}</b>
        <small>{props.note}</small>
      </span>
    </>
  );
}

function PageHead(props: { user: Me }) {
  const [reimportOpen, setReimportOpen] = createSignal(false);
  return (
    <>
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
          <a class="tool-btn" href={HELP_LINKS.pokeTokenBar} data-link="">
            <ToolText icon="sparkle" label="PokeTokenBar 6.ª a 9.ª" note="Cría Kalos a Paldea" />
          </a>
          <button type="button" class="tool-btn" aria-expanded={reimportOpen() ? 'true' : 'false'} onClick={() => setReimportOpen(!reimportOpen())}>
            <ToolText icon="download" label="Actualizar save" note="Sube uno más nuevo" />
          </button>
        </div>
      </div>
      <div class="reimport" hidden={!reimportOpen()}>
        <UpdateSavePanel onDone={() => setReimportOpen(false)} />
      </div>
    </>
  );
}

function SheetBar(props: { user: Me; selected: string | null; listed: readonly string[]; onBack: () => void; onSelect: (uid: string) => void; onLead: (from: number) => void }) {
  const inTeam = () => (props.selected ? props.user.team.indexOf(props.selected) : -1);
  const pages = () => (inTeam() >= 0 ? props.user.team : props.listed);
  const at = () => (props.selected ? pages().indexOf(props.selected) : -1);
  const mon = () => props.user.roster.find((candidate) => candidate.uid === props.selected);
  return (
    <div class="mon-sheet-bar">
      <button type="button" class="btn sm ghost sheet-back" onClick={() => props.onBack()}>
        ← Volver
      </button>
      <b class="sheet-title">{mon()?.name ?? ''}</b>
      <Show when={at() >= 0} fallback={<span />}>
        <div class="sheet-pager" role="group" aria-label={inTeam() >= 0 ? 'Tu equipo' : 'Tu colección'}>
          <button type="button" class="btn sm ghost" aria-label="Anterior" disabled={at() === 0} onClick={() => props.onSelect(pages()[at() - 1])}>
            ‹
          </button>
          <span>{`${at() + 1} de ${pages().length}`}</span>
          <button type="button" class="btn sm ghost" aria-label="Siguiente" disabled={at() === pages().length - 1} onClick={() => props.onSelect(pages()[at() + 1])}>
            ›
          </button>
        </div>
      </Show>
      <Show when={inTeam() > 0}>
        <button type="button" class="btn sm sheet-lead" onClick={() => props.onLead(inTeam())}>
          <Glyph name="crown" /> Hacer líder · sale primero a pelear
        </button>
      </Show>
    </div>
  );
}

const looksReady = (look: RosterMon, unlocked: readonly RosterMon[]) => Promise.all(formLooks(look, unlocked).map(({ preview }) => spriteReady(creature.spriteURL(preview))));

function Collection(props: { user: Me }) {
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(untrack(() => location.search));
  const pick = () => new URLSearchParams(location.search).get('p');
  const [opened, setOpened] = createSignal<Opened | null>((previous) => {
    const uid = pick();
    return !uid || uid === previous?.uid ? (previous ?? null) : { uid };
  });
  const sheetOpen = () => Boolean(pick());
  const [pop, setPop] = createSignal<string | null>(null);
  const selected = () => (sheetOpen() ? (opened()?.uid ?? null) : null);
  const party = createMemo(() => partyOf(props.user.roster, props.user.team));
  const cards = createMemo(() => speciesCards(props.user.roster, { team: props.user.team, preferred: props.user.preferred ?? [] }));
  const [filter, setFilter] = createSignal<RosterFilter>(NO_ROSTER_FILTER);
  const [edited, setEdited] = createSignal<number[]>([]);
  const shown = createMemo(() => filteredCards(cards(), filter(), { team: props.user.team, edited: edited() }));
  const refilter: RosterFilterUpdate = (update) => {
    setEdited([]);
    setFilter(update);
  };
  const cardOf = (uid: string) => cards().find((card) => card.unlocked.some((mon) => mon.uid === uid));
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
  const arrivalCry = untrack(() => spriteOf(params.get('p') ?? ''));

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
    navigate(`${COLLECTION_PATH}?p=${uid}`, { replace: untrack(sheetOpen), scroll: false });
  }

  async function changeLook({ uid, form }: LookChange) {
    try {
      if (form !== undefined) await api(`/api/me/mons/${uid}`, { method: 'PUT', body: { form } });
      const { me: next } = await api<{ me: Me }>('/api/me', form === undefined ? { method: 'PUT', body: { preferred: uid } } : undefined);
      const look = next.roster.find((mon) => mon.uid === uid);
      if (look) {
        await looksReady(look, next.roster.filter((mon) => mon.species === look.species));
        setEdited((species) => [...species, look.species]);
      }
      setMe(next);
    } catch (failure) {
      toast((failure as Error).message);
    }
  }

  function onScreen(): SpeciesCard[] {
    const boxes = [...document.querySelectorAll('.coll-card')].map((card) => card.getBoundingClientRect());
    return shown().filter((_, index) => boxes[index] && boxes[index].bottom > 0 && boxes[index].top < window.innerHeight);
  }

  async function showAllShiny(shiny: boolean) {
    try {
      const { me: next } = await api<{ me: Me }>('/api/me', { method: 'PUT', body: { allShiny: shiny } });
      const visible = new Set(onScreen().map((card) => card.species));
      const changed = speciesCards(next.roster, { team: next.team, preferred: next.preferred ?? [] }).filter((card) => visible.has(card.species) || next.team.includes(card.shown.uid));
      await Promise.all(changed.map((card) => spriteReady(creature.spriteURL(card.shown))));
      setEdited(shown().map((card) => card.species));
      setMe(next);
    } catch (failure) {
      toast((failure as Error).message);
    }
  }

  async function changeLookInSheet(change: LookChange) {
    if (!discardConfirmed()) return;
    await changeLook(change);
    select(change.uid);
  }

  function closeSheet() {
    if (!discardConfirmed()) return;
    navigate(COLLECTION_PATH, { replace: true, scroll: false });
  }

  useBeforeLeave((event) => {
    if (event.defaultPrevented) return;
    if (typeof event.to === 'string') {
      const next = new URL(event.to, window.location.href);
      const nextPick = next.searchParams.get('p');
      if (next.pathname === COLLECTION_PATH && nextPick === untrack(selected)) return;
    }
    if (!discardConfirmed()) event.preventDefault();
  });
  onSettled(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty()) event.preventDefault();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && untrack(sheetOpen)) closeSheet();
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('keydown', closeOnEscape);
    cry(arrivalCry);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('keydown', closeOnEscape);
    };
  });

  return (
    <>
      <PageHead user={props.user} />
      <PartyBoard party={party()} actions={{ selected, pop, select, move, remove: toggle }} ref={(el) => (partyRow = el)} />
      <div class={`sheet-scrim${sheetOpen() ? ' is-open' : ''}`} onClick={closeSheet} />
      <div class={`mon-sheet${sheetOpen() ? ' is-open' : ''}`}>
        <SheetBar user={props.user} selected={opened()?.uid ?? null} listed={shown().map((card) => card.shown.uid)} onBack={closeSheet} onSelect={select} onLead={(from) => void move(from, 0)} />
        <section class="mon-panel" ref={(el) => (panel = el)}>
          <Show when={opened()}>
            {(shown) => (
              <MonEditorPanel
                opened={shown()}
                panel={() => panel}
                card={cardOf}
                onLook={changeLookInSheet}
                party={{ inParty: (uid) => props.user.team.includes(uid), toggle }}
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
      <CollectionGrid shown={shown()} total={cards().length} team={props.user.team} actions={{ selected, select, toggle }} onLook={changeLook} allShiny={allShiny(cards())} onAllShiny={showAllShiny} filter={filter()} onFilter={refilter} />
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

function GoToPokeTokenBarHelp() {
  useNavigate()(HELP_LINKS.pokeTokenBar, { replace: true });
  return null;
}

export function CollectionPage(): JSX.Element {
  const location = useLocation();
  if (untrack(() => location.hash) === POKETOKENBAR_HASH) return <GoToPokeTokenBarHelp />;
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
