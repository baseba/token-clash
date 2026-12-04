import { RADIO_REGIONS, radioTrack, STATION_NAME_MAX, STATION_QUEUE_MAX } from '../shared/radio.js?v=dev';
import { glyph } from './glyphs.js?v=dev';

const STATION_KEY = 'tc_station';

export function createStationFeed({ open, storage, onFrame, retryIn = (ms, retry) => setTimeout(retry, ms) }) {
  const read = () => {
    try {
      return storage?.getItem(STATION_KEY) || null;
    } catch {
      return null;
    }
  };
  const write = (id) => {
    try {
      storage?.setItem(STATION_KEY, id);
    } catch {}
  };
  let tuned = read();
  let socket = null;
  let attempts = 0;
  let last = null;

  const send = (message) => socket?.readyState === 1 && socket.send(JSON.stringify(message));

  function connect() {
    if (!tuned || socket) return;
    const current = open();
    socket = current;
    current.onopen = () => {
      attempts = 0;
      send({ type: 'radio', station: tuned });
    };
    current.onmessage = (event) => {
      const frame = JSON.parse(event.data);
      if (frame.type !== 'radio' || socket !== current || frame.stationId !== tuned) return;
      last = frame.station;
      if (!frame.station) forget();
      onFrame(frame);
    };
    current.onclose = () => {
      if (socket !== current) return;
      socket = null;
      if (!tuned) return;
      attempts += 1;
      retryIn(Math.min(8000, 500 * 2 ** attempts), connect);
    };
  }

  function disconnect() {
    const current = socket;
    socket = null;
    if (current) {
      current.onclose = null;
      current.close();
    }
  }

  function forget() {
    tuned = null;
    last = null;
    write(null);
    disconnect();
  }

  connect();
  return {
    get tuned() {
      return tuned;
    },
    get station() {
      return last;
    },
    tune(stationId) {
      if (stationId === tuned) return;
      if (!stationId) {
        forget();
        onFrame(null);
        return;
      }
      tuned = stationId;
      last = null;
      write(stationId);
      if (socket) send({ type: 'radio', station: stationId });
      else connect();
    },
  };
}

const trackTitle = (id) => radioTrack(id)?.title ?? id;
const trackLine = (id) => {
  const track = radioTrack(id);
  return track ? `${track.title} · ${RADIO_REGIONS[track.region]}` : id;
};
const listenersLabel = (count) => (count === 1 ? '1 oyente' : `${count} oyentes`);

export function stationsPanel({ element, api, toast, feed }) {
  const root = element('div', { class: 'station-panel' });
  let stations = null;

  async function load() {
    try {
      stations = (await api('/api/radio/stations')).stations;
    } catch (error) {
      toast(error.message);
      stations = stations ?? [];
    }
    paint();
  }

  function row(station) {
    const on = feed.tuned === station.ownerId;
    const playing = station.nowPlaying ? trackLine(station.nowPlaying.track) : 'En silencio: el DJ todavía no pone nada.';
    return element('div', { class: `station-row${on ? ' is-on' : ''}` },
      element('div', { class: 'station-info' },
        element('b', { class: 'radio-title' }, on ? element('span', { class: 'live-dot on' }) : null, on ? ' ' : '', station.name),
        element('span', { class: 'muted small' }, `DJ ${station.ownerName} · ${listenersLabel(station.listeners)}`),
        element('span', { class: 'small' }, station.nowPlaying ? '♪ ' : '', playing),
      ),
      on
        ? element('button', { class: 'btn sm danger', type: 'button', onclick: () => tune(null) }, glyph('stop'), ' Dejar de escuchar')
        : element('button', { class: 'btn sm primary', type: 'button', onclick: () => tune(station.ownerId) }, glyph('headphones'), ' Escuchar'),
    );
  }

  function tune(stationId) {
    feed.tune(stationId);
    load();
  }

  function paint() {
    if (!stations) return root.replaceChildren(element('p', { class: 'muted' }, 'Buscando estaciones…'));
    root.replaceChildren(
      element('p', { class: 'muted small' }, 'Cada estación es de un entrenador: el DJ elige la cola y todos escuchan lo mismo, al mismo tiempo.'),
      stations.length ? element('div', { class: 'radio-list' }, stations.map(row)) : element('p', { class: 'muted' }, 'No hay estaciones al aire. Abre la tuya en "Mi estación".'),
    );
  }

  function update(view) {
    if (!view || !stations) return;
    stations = stations.map((station) => (station.ownerId === view.ownerId ? view : station));
  }

  return { root, load, paint, update };
}

export function myStationPanel({ element, api, toast, feed, session, onChange }) {
  let station;
  const message = element('p', { class: 'muted' });
  const nameInput = element('input', { type: 'text', maxlength: STATION_NAME_MAX, required: true, placeholder: 'Radio Kanto', 'aria-label': 'Nombre de la estación' });
  const submit = element('button', { class: 'btn sm primary', type: 'submit' });
  const form = element('form', { class: 'station-form', onsubmit: (event) => {
    event.preventDefault();
    const opening = !station;
    act(() => api('/api/radio/station', { method: 'PUT', body: { name: nameInput.value } })).then(() => {
      if (opening && station) feed.tune(station.ownerId);
    });
  } }, nameInput, submit);
  const details = element('div', { class: 'station-panel' });
  const root = element('div', { class: 'station-panel' }, message, form, details);

  async function load() {
    const me = session();
    if (!me) {
      station = undefined;
      return paint();
    }
    try {
      station = (await api(`/api/radio/stations/${encodeURIComponent(me.id)}`)).station;
    } catch (error) {
      if (error.status !== 404) toast(error.message);
      station = null;
    }
    paint();
  }

  async function act(request) {
    try {
      station = (await request()).station;
    } catch (error) {
      toast(error.message);
      if (error.status === 409 || error.status === 404) return load();
    }
    paint();
  }

  const setQueue = (queue) => act(() => api('/api/radio/station/queue', { method: 'PUT', body: { queue, playing: station.nowPlaying?.startedAt ?? null } }));
  const move = (from, to) => {
    const queue = [...station.queue];
    const [track] = queue.splice(from, 1);
    queue.splice(to, 0, track);
    setQueue(queue);
  };

  function add(trackId) {
    if (station) setQueue([...station.queue, trackId]);
  }

  function queueRow(trackId, index) {
    const last = index === station.queue.length - 1;
    return element('div', { class: 'station-queue-item' },
      element('span', { class: 'radio-title' }, element('span', { class: 'muted' }, `${index + 1}. `), trackTitle(trackId)),
      element('span', { class: 'row' },
        element('button', { class: 'btn sm ghost icon-btn', type: 'button', 'aria-label': 'Subir', disabled: index === 0, onclick: () => move(index, index - 1) }, '↑'),
        element('button', { class: 'btn sm ghost icon-btn', type: 'button', 'aria-label': 'Bajar', disabled: last, onclick: () => move(index, index + 1) }, '↓'),
        element('button', { class: 'btn sm ghost icon-btn', type: 'button', 'aria-label': 'Quitar', onclick: () => setQueue(station.queue.filter((_, i) => i !== index)) }, '✕'),
      ),
    );
  }

  function paint() {
    paintPanel();
    onChange();
  }

  function paintPanel() {
    form.hidden = station === undefined;
    message.hidden = !!station;
    details.hidden = !station;
    if (station === undefined) {
      message.textContent = session() ? 'Cargando tu estación…' : 'Importa tu equipo para abrir tu propia estación.';
      return;
    }
    if (nameInput.ownerDocument.activeElement !== nameInput) nameInput.value = station?.name ?? `Radio de ${session().name}`.slice(0, STATION_NAME_MAX);
    submit.replaceChildren(...(station ? ['Cambiar nombre'] : [glyph('radio'), ' Abrir estación']));
    if (!station) {
      message.textContent = 'Abre tu estación, arma la cola y deja que otros entren a escuchar lo que pones.';
      return;
    }
    const tunedHere = feed.tuned === station.ownerId;
    const playing = station.nowPlaying;
    details.replaceChildren(
      element('div', { class: 'radio-now' },
        playing
          ? element('p', null, element('span', { class: 'live-dot on' }), ' Al aire ', element('b', null, trackTitle(playing.track)), element('span', { class: 'muted' }, ` · ${listenersLabel(station.listeners)}`))
          : element('p', { class: 'muted' }, 'En silencio: agrega canciones a la cola.'),
        station.queue.length ? null : playing ? element('p', { class: 'muted small' }, 'La cola está vacía: la última canción sigue en loop.') : null,
        element('div', { class: 'row' },
          element('button', { class: 'btn sm', type: 'button', disabled: !station.queue.length, onclick: () => act(() => api('/api/radio/station/skip', { method: 'POST' })) }, glyph('skip'), ' Saltar'),
          tunedHere ? null : element('button', { class: 'btn sm', type: 'button', onclick: () => { feed.tune(station.ownerId); paint(); } }, glyph('headphones'), ' Escucharla'),
          element('button', { class: 'btn sm danger', type: 'button', onclick: () => {
            if (!confirm('¿Cerrar tu estación? Se borra la cola y los oyentes dejan de escucharla.')) return;
            act(() => api('/api/radio/station', { method: 'DELETE' }));
          } }, 'Cerrar estación'),
        ),
      ),
      element('b', { class: 'small' }, `Cola (${station.queue.length}/${STATION_QUEUE_MAX})`),
      station.queue.length ? element('div', { class: 'station-queue' }, station.queue.map(queueRow)) : element('p', { class: 'muted small' }, 'Elige canciones de la lista de abajo para agregarlas.'),
    );
  }

  function update(view) {
    if (!view || !station || view.ownerId !== station.ownerId) return;
    station = view;
    paintPanel();
  }

  return {
    root,
    load,
    paint,
    add,
    update,
    get open() {
      return !!station;
    },
  };
}
