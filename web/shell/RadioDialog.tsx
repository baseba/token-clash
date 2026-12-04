import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { api, wsURL } from '../api/client.ts';
import { Glyph } from '../ui/Glyph.tsx';
import { SearchField } from '../ui/SearchField.tsx';
import { radio, radioStation } from '../served.ts';
import { music } from '../state/audio.ts';
import { me } from '../auth/session.ts';
import { storage } from '../state/storage.ts';
import { toast } from '../state/toast.ts';
import { element } from './hyperscript.ts';

interface StationView {
  ownerId: string;
  name: string;
}

const RADIO_TABS = { tracks: 'Pistas', stations: 'Estaciones', mine: 'Mi estación' };
type RadioTab = keyof typeof RADIO_TABS;

const KINDS: Record<string, string> = radio.RADIO_KINDS;
const REGIONS: Record<string, string> = radio.RADIO_REGIONS;
type RadioTrack = (typeof radio.RADIO_TRACKS)[number];

interface Listening {
  playing: RadioTrack['id'] | null;
  tuned: string | null;
  station: StationView | null;
  mineOpen: boolean;
}
const TRACKS = radio.RADIO_TRACKS;

export function RadioDialog() {
  const [tab, setTab] = createSignal<RadioTab>('tracks');
  const [query, setQuery] = createSignal('');
  const [kind, setKind] = createSignal('');
  const [region, setRegion] = createSignal('');
  let dialog!: HTMLDialogElement;
  const feed = radioStation.createStationFeed({
    open: () => new WebSocket(wsURL()),
    storage,
    onFrame: (frame: { station?: StationView | null } | null) => {
      music.tuneStation(frame);
      stations.update(frame?.station ?? null);
      mine.update(frame?.station ?? null);
      refresh();
      if (dialog.open && tab() === 'stations') stations.paint();
    },
  });
  const stations = radioStation.stationsPanel({ element, api, toast, feed });
  const mine = radioStation.myStationPanel({ element, api, toast, feed, session: me, onChange: () => refresh() });
  const listening = (): Listening => ({ playing: music.radio, tuned: feed.tuned, station: feed.station, mineOpen: mine.open });
  const [heard, setHeard] = createSignal<Listening>(listening());
  const refresh = () => setHeard(listening());
  const playing = createMemo(() => heard().playing);
  const tuned = createMemo(() => heard().tuned);
  const station = createMemo(() => heard().station);
  const mineOpen = createMemo(() => heard().mineOpen);

  const track = () => (radio.radioTrack(playing()) as RadioTrack | null) ?? null;
  const shown = createMemo(() => {
    const words = query().trim().toLowerCase();
    return TRACKS.filter((item) => (!kind() || item.kind === kind()) && (!region() || item.region === region()) && (!words || `${item.title} ${REGIONS[item.region]}`.toLowerCase().includes(words)));
  });
  const tip = () => {
    const current = track();
    if (tuned()) return `Escuchando: ${station()?.name ?? 'una estación'}`;
    return current ? `Radio: ${current.title}` : 'Radio';
  };

  const tune = (id: RadioTrack['id'] | null) => {
    if (id) feed.tune(null);
    music.setRadio(id);
    refresh();
  };
  const show = (next: RadioTab) => {
    setTab(next);
    if (next === 'stations') {
      stations.paint();
      void stations.load();
    }
    if (next === 'mine') void mine.load();
  };
  const openDialog = () => {
    if (!dialog.open) dialog.showModal();
    show(tab());
  };
  const shuffle = () => {
    const pool = shown();
    if (pool.length) tune(pool[Math.floor(Math.random() * pool.length)].id);
  };
  createEffect(
    () => tab(),
    (current) => {
      stations.root.hidden = current !== 'stations';
    },
  );

  const tags = (item: RadioTrack) => (
    <span class="radio-tags">
      <span class={`chip radio-kind ${item.kind}`}>{KINDS[item.kind]}</span>
      <span class="chip">{REGIONS[item.region]}</span>
    </span>
  );
  const trackItem = (item: RadioTrack, adding: boolean) => {
    if (adding) {
      return (
        <button type="button" class="radio-item" onClick={() => mine.add(item.id)}>
          <span class="radio-title">＋ {item.title}</span>
          {tags(item)}
        </button>
      );
    }
    const on = () => !tuned() && playing() === item.id;
    return (
      <button type="button" class={`radio-item${on() ? ' is-on' : ''}`} role="option" aria-selected={on() ? 'true' : 'false'} onClick={() => tune(item.id)}>
        <span class="radio-title">
          {on() ? '▶ ' : ''}
          {item.title}
        </span>
        {tags(item)}
      </button>
    );
  };
  const picker = (adding: boolean) => (
    <>
      <div class="radio-filters">
        <SearchField placeholder="Buscar canción…" aria-label="Buscar canción" value={query()} onInput={(event) => setQuery(event.currentTarget.value)} />
        <select aria-label="Tipo de canción" onChange={(event) => setKind(event.currentTarget.value)}>
          <option value="">Batalla y otras</option>
          {Object.entries(KINDS).map(([value, label]) => (
            <option value={value} selected={kind() === value}>
              {label}
            </option>
          ))}
        </select>
        <select aria-label="Región o generación" onChange={(event) => setRegion(event.currentTarget.value)}>
          <option value="">Todas las regiones</option>
          {Object.entries(REGIONS).map(([value, label]) => (
            <option value={value} selected={region() === value}>
              {label}
            </option>
          ))}
        </select>
        <span class="muted small">{shown().length} canciones</span>
      </div>
      <div class="radio-list" role="listbox" aria-label="Canciones">
        <For each={shown()} fallback={<p class="muted">Ninguna canción coincide con el filtro.</p>}>
          {(item) => trackItem(item, adding)}
        </For>
      </div>
    </>
  );

  return (
    <>
      <button class={`sound-btn radio-btn${tuned() || track() ? ' on' : ''}`} type="button" aria-label="Radio" aria-haspopup="dialog" data-tip={tip()} onClick={openDialog}>
        <Glyph name="radio" />
      </button>
      <dialog ref={dialog} class="info-dlg radio-dlg" onClick={(event) => event.target === dialog && dialog.close()}>
        <div class="radio-body">
          <div class="row between">
            <h2>
              <Glyph name="radio" /> Radio
            </h2>
            <button class="btn sm ghost" type="button" aria-label="Cerrar" onClick={() => dialog.close()}>
              ✕
            </button>
          </div>
          <div class="segmented radio-tabs" role="group" aria-label="Radio">
            {(Object.keys(RADIO_TABS) as RadioTab[]).map((value) => (
              <button type="button" class="seg-item" data-tab={value} aria-pressed={tab() === value ? 'true' : 'false'} onClick={() => show(value)}>
                {RADIO_TABS[value]}
              </button>
            ))}
          </div>
          <div class="radio-tab" hidden={tab() !== 'tracks'}>
            <div class="radio-now">
              {tuned() ? (
                <p>
                  <span class="live-dot on" /> Escuchas la estación <b>{station()?.name ?? '…'}</b>
                  <span class="muted">. Elegir una canción deja de escucharla.</span>
                </p>
              ) : (
                <Show when={track()} fallback={<p class="muted">Apagada: suena la música de cada pantalla. Elige una canción para que suene en todo el sitio.</p>}>
                  {(current) => (
                    <p>
                      <span class="live-dot on" /> Sonando <b>{current().title}</b>
                      <span class="muted"> · {REGIONS[current().region]}</span>
                    </p>
                  )}
                </Show>
              )}
              <div class="row">
                <button class="btn sm" type="button" onClick={shuffle}>
                  <Glyph name="shuffle" /> Al azar
                </button>
                <Show when={track() && !tuned()}>
                  <button class="btn sm danger" type="button" onClick={() => tune(null)}>
                    <Glyph name="stop" /> Apagar radio
                  </button>
                </Show>
              </div>
            </div>
            <Show when={tab() !== 'mine'}>{picker(false)}</Show>
          </div>
          {stations.root}
          <div class="radio-tab" hidden={tab() !== 'mine'}>
            {mine.root}
            <div class="radio-tab" hidden={!mineOpen()}>
              <b class="small">Agregar canciones</b>
              <Show when={tab() === 'mine'}>{picker(true)}</Show>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
