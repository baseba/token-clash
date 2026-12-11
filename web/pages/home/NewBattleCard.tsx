import { createSignal, For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useLocation, useNavigate } from '@solidjs/router';
import { api } from '../../api/client.ts';
import { Glyph } from '../../ui/Glyph.tsx';
import { AI_LABEL, AI_ORDER, FORMAT_PICKS, MODE_ICON, MODE_LABEL, PARTY_SIZE, QUEUE_SEARCH, TURN_SECONDS, type AiLevel, type BattleMode, type MatchFormat, type QueueFormat } from '../../lib/battle.ts';
import { plural } from '../../lib/format.ts';
import { towerCast } from '../../served.ts';
import type { Me } from '../../auth/session.ts';
import { toast } from '../../state/toast.ts';

type Rival = 'friend' | 'ai' | 'tournament' | 'tower';
type Partner = 'friend' | 'random';
type Visibility = 'public' | 'private';
type TowerLength = number | 'infinite';

interface Climb {
  floor: number;
  length: number | null;
  difficulty: AiLevel;
  party: unknown[];
  cleared: number;
}

interface Choice<Value> {
  value: Value;
  label: string;
  icon?: string;
  desc?: string;
}

const TOURNAMENT_SIZES: Choice<number>[] = [4, 8, 16].map((players) => ({ value: players, label: String(players) }));

const AI_NOTES: Record<AiLevel, Record<BattleMode, string>> = {
  easy: {
    team: 'Los dados sortean sus 6 entre todos los Pokémon evolucionados de la 1.ª a la 9.ª generación, con movimientos al azar. Ataca casi sin pensar, como un Pokémon salvaje.',
    random: 'Sus 6 también salen de los dados, solo entre Pokémon evolucionados. Ataca casi sin pensar, como un Pokémon salvaje.',
  },
  mid: {
    team: 'Sus 6 salen del 80 % más fuerte de los evolucionados, con movimientos al azar. Como un entrenador normal: evita movimientos inútiles y busca el KO, pero no cambia de Pokémon.',
    random: 'Sus 6 salen de los dados, solo entre Pokémon evolucionados. Como un entrenador normal: evita movimientos inútiles y busca el KO, pero no cambia de Pokémon.',
  },
  hard: {
    team: 'Sus 6 salen del 60 % más fuerte, entrenados: movimientos con STAB y cobertura, naturaleza y EVs a su favor. Prefiere el mayor daño, se prepara el primer turno y a veces cambia si va perdiendo.',
    random: 'Sus 6 salen de los dados, solo entre Pokémon evolucionados. Prefiere el mayor daño, se prepara el primer turno, elige bien quién entra y a veces cambia si va perdiendo.',
  },
  veryhard: {
    team: 'Sus 6 salen del 50 % más fuerte, entrenados y llevando a los mejores. Calcula la carrera de velocidad y los KO en dos golpes, prevé tu respuesta y cambia cuando le conviene, sin errores.',
    random: 'Sus 6 salen de los dados, solo entre Pokémon evolucionados, pero calcula velocidad y daño, prevé tu respuesta y cambia cuando le conviene.',
  },
  skynet: {
    team: 'Sus 6 salen del 40 % más fuerte, entrenados. En cada turno Jev, un modelo de decisiones, elige qué ataque usar o a quién sacar.',
    random: 'Sus 6 salen de los dados, solo entre Pokémon evolucionados. En cada turno Jev, un modelo de decisiones, elige qué ataque usar o a quién sacar.',
  },
};

const TOWER_NOTES: Record<AiLevel, string> = {
  easy: 'Rivales unos niveles bajo la curva y una IA que ataca casi sin pensar. Para conocer la torre.',
  mid: 'Rivales a tu nivel. La IA evita lo inútil y busca el KO, como un entrenador normal.',
  hard: 'Rivales a tu nivel, entrenados. La IA prefiere el mayor daño, se prepara y a veces cambia.',
  veryhard: 'Rivales sobre la curva, entrenados. La IA calcula velocidad y daño y prevé tu respuesta.',
  skynet: 'Rivales sobre la curva. Jev, un modelo de decisiones, juega cada turno del rival.',
};

const RIVALS: Choice<Rival>[] = [
  { value: 'friend', icon: 'users', label: 'Contra otro jugador', desc: 'Entras a una sala abierta o abres una nueva.' },
  { value: 'ai', icon: 'robot', label: 'La IA', desc: 'Peleas ahora mismo, con Pokémon de la 1.ª a la 9.ª generación.' },
  { value: 'tournament', icon: 'trophy', label: 'Torneo', desc: 'De 4, 8 o 16 jugadores, con IAs para rellenar.' },
  { value: 'tower', icon: 'flag', label: 'La Torre', desc: 'Sube piso a piso desde el nivel 5 con tu colección. Se guarda entre pisos.' },
];

const MODES: Choice<BattleMode>[] = [
  { value: 'team', icon: MODE_ICON.team, label: MODE_LABEL.team, desc: `Los ${PARTY_SIZE} que armaste.` },
  { value: 'random', icon: MODE_ICON.random, label: MODE_LABEL.random, desc: `Los dados sortean ${PARTY_SIZE} de tu colección, con movimientos y habilidad al azar.` },
];

const AI_FORMATS: Choice<MatchFormat>[] = [
  { value: 'singles', label: 'Individual' },
  { value: 'doubles', label: 'Dobles' },
];

const PLAYER_FORMATS: Choice<MatchFormat>[] = [...AI_FORMATS, { value: 'duo', label: '2 vs 2' }];

const PARTNERS: Choice<Partner>[] = [
  { value: 'random', icon: 'dice', label: 'Al azar' },
  { value: 'friend', icon: 'users', label: 'Con amigos' },
];

const PARTNER_NOTES: Record<Partner, string> = {
  random: 'Buscamos a otros tres jugadores que también quieran 2 vs 2. Si invitas a alguien con el link, pelea a tu lado.',
  friend: 'Abres tu sala y mandas el link: el primero se sienta a tu lado y los siguientes enfrente. Puedes sentar IAs en los asientos libres.',
};

const FORMAT_NOTES: Record<MatchFormat, string> = {
  singles: 'Uno contra uno: sale un Pokémon por lado.',
  doubles: `Dos contra dos a la vez: eliges ${FORMAT_PICKS.doubles} de tus ${PARTY_SIZE}, los 2 primeros salen juntos y cada turno mandas a los dos.`,
  duo: `Dos parejas, cuatro jugadores: cada uno elige ${FORMAT_PICKS.duo} de sus ${PARTY_SIZE} y manda a uno de los dos Pokémon de su lado.`,
};

const SOLO_QUEUE_NOTE = `Solocola: te emparejamos con el próximo jugador que busque dobles en el mismo modo. Eliges ${FORMAT_PICKS.doubles} de tus ${PARTY_SIZE} y cada turno mandas a los dos. Mientras esperas puedes jugar contra la IA.`;

const DUO_QUEUE_NOTE = `Sala 2 vs 2: cuatro asientos, dos por lado. Cada uno elige ${FORMAT_PICKS.duo} de sus ${PARTY_SIZE} y manda a uno de los dos Pokémon de su lado. Sin ranking: es para jugar con amigos.`;

const QUEUE_NOTES: Record<QueueFormat, string> = { doubles: SOLO_QUEUE_NOTE, duo: DUO_QUEUE_NOTE };

const VISIBILITIES: Choice<Visibility>[] = [
  { value: 'public', icon: 'globe', label: 'Pública' },
  { value: 'private', icon: 'lock', label: 'Privada' },
];

const lengthLabel = (length: TowerLength) => (length === 'infinite' ? 'Infinita' : `${length} pisos`);
const TOWER_LENGTHS: Choice<TowerLength>[] = towerCast.TOWER_LENGTHS.map((floors: number | null) => {
  const length = floors ?? 'infinite';
  return { value: length, label: lengthLabel(length) };
});

function ChoiceItems<Value>(props: { kind: 'pick' | 'seg'; options: Choice<Value>[]; current: Value; onPick: (value: Value) => void }) {
  return (
    <For each={props.options} keyed={(option) => option.value}>
      {(option) => (
        <button type="button" class={`${props.kind}-item`} aria-pressed={option().value === props.current ? 'true' : 'false'} onClick={() => props.onPick(option().value)}>
          <Show when={option().icon}>
            {(icon) => (
              <span class={`${props.kind}-icon`} aria-hidden="true">
                <Glyph name={icon()} />
              </span>
            )}
          </Show>
          <Show when={option().desc} fallback={option().label}>
            <span class={`${props.kind}-text`}>
              <b>{option().label}</b>
              <small>{option().desc}</small>
            </span>
          </Show>
        </button>
      )}
    </For>
  );
}

function Field(props: { label: string; hidden?: boolean; children: JSX.Element }) {
  return (
    <div class={`nb-field${props.hidden ? ' is-hidden' : ''}`}>
      <span class="nb-label">{props.label}</span>
      {props.children}
    </div>
  );
}

const rivalFromSearch = (search: string): Rival => (new URLSearchParams(search).get('rival') === 'torre' ? 'tower' : 'friend');

export function NewBattleCard(props: { me: Me }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [rival, setRival] = createSignal<Rival>(() => rivalFromSearch(location.search));
  const [mode, setMode] = createSignal<BattleMode>('team');
  const [visibility, setVisibility] = createSignal<Visibility>('public');
  const [size, setSize] = createSignal(8);
  const [aiLevel, setAiLevel] = createSignal<AiLevel>('mid');
  const [format, setFormat] = createSignal<MatchFormat>('singles');
  const [partner, setPartner] = createSignal<Partner>('random');
  const [towerLength, setTowerLength] = createSignal<TowerLength>(25);
  const [climb, setClimb] = createSignal<Climb | null>(null);
  const [starting, setStarting] = createSignal(false);
  api<{ run: Climb | null }>('/api/tower').then(
    (data) => setClimb(data.run),
    () => undefined,
  );

  const tower = () => rival() === 'tower';
  const tournament = () => rival() === 'tournament';
  const formats = (): Choice<MatchFormat>[] => {
    if (rival() === 'friend') return PLAYER_FORMATS;
    return rival() === 'ai' && aiLevel() !== 'skynet' ? AI_FORMATS : [];
  };
  const doublesOffered = () => formats().length > 0;
  const shownFormat = (): MatchFormat => (formats().some((option) => option.value === format()) ? format() : 'singles');
  const doubles = () => shownFormat() === 'doubles';
  const queueFormat = (): QueueFormat | null => {
    const shown = shownFormat();
    return rival() === 'friend' && shown !== 'singles' ? shown : null;
  };
  const queueing = () => queueFormat() !== null;
  const formatNote = () => {
    const queued = queueFormat();
    return queued ? QUEUE_NOTES[queued] : FORMAT_NOTES[shownFormat()];
  };
  const aiLevels = () => AI_ORDER.filter((level) => props.me.aiLevels.includes(level)).map((level) => ({ value: level, label: AI_LABEL[level] }));
  const roomNote = () => {
    if (visibility() === 'private') return 'No aparece en Salas abiertas: solo entra quien tenga el link que te damos.';
    return tournament()
      ? 'Si ya hay un torneo abierto con este modo y tamaño, entras a ese. Si no, abrimos el tuyo y aparece en Salas abiertas.'
      : 'Si ya hay una sala abierta con este modo, entras a esa. Si no, abrimos la tuya y aparece en Salas abiertas.';
  };
  const start = (): [icon: string, text: string] => {
    const running = climb();
    if (tower()) return running ? ['flag', `Continuar subida · piso ${running.floor}`] : ['flag', `Subir a la torre · ${AI_LABEL[aiLevel()]} · ${lengthLabel(towerLength())}`];
    if (rival() === 'ai') return ['robot', `Pelear contra la IA · ${AI_LABEL[aiLevel()]}${doubles() ? ' · Dobles' : ''}`];
    if (queueFormat() === 'doubles') return ['swords', 'Buscar rival · Solocola'];
    if (queueFormat() === 'duo') return partner() === 'random' ? ['search', 'Buscar jugadores · 2 vs 2'] : ['users', 'Armar sala · 2 vs 2'];
    if (tournament()) return visibility() === 'public' ? ['trophy', `Buscar torneo de ${size()}`] : ['lock', `Crear torneo privado de ${size()}`];
    return visibility() === 'public' ? ['swords', 'Buscar rival'] : ['lock', 'Crear sala privada'];
  };

  const createBattle = async () => {
    if (tower() && climb()) return navigate('/torre');
    setStarting(true);
    try {
      if (tower()) {
        const length = towerLength();
        await api('/api/tower', { method: 'POST', body: { difficulty: aiLevel(), length: length === 'infinite' ? null : length } });
        return navigate('/torre');
      }
      const queued = queueFormat();
      if (queued) {
        const { party } = await api<{ party: { id: string } }>('/api/parties', { method: 'POST', body: { format: queued, mode: mode(), ...(queued === 'duo' ? { partner: partner() } : {}) } });
        return navigate(`/cola/${party.id}${QUEUE_SEARCH[queued]}`);
      }
      if (tournament()) {
        const { tournament: created, joined } = await api<{ tournament: { id: string }; joined: boolean }>('/api/tournaments', { method: 'POST', body: { mode: mode(), size: size(), visibility: visibility() } });
        if (joined) toast('Te uniste a un torneo abierto');
        return navigate(`/t/${created.id}`);
      }
      const opponent = rival() === 'ai' ? { ai: aiLevel(), ...(doubles() ? { format: 'doubles' } : {}) } : { visibility: visibility() };
      const { challenge, joined } = await api<{ challenge: { id: string; host: { name: string } }; joined: boolean }>('/api/challenges', { method: 'POST', body: { mode: mode(), ...opponent } });
      if (joined) toast(`Te uniste a la sala de ${challenge.host.name}`);
      navigate(`/b/${challenge.id}`);
    } catch (failure) {
      toast((failure as Error).message);
      setStarting(false);
    }
  };

  return (
    <div class="card">
      <div class="nb-head">
        <h2>Nueva batalla</h2>
        <p class="muted small">
          Cada uno ve los {PARTY_SIZE} del otro y elige {FORMAT_PICKS[shownFormat()]} · turnos de {TURN_SECONDS[shownFormat()]} s
        </p>
      </div>
      <div class="nb-form">
        <Field label="Juego">
          <div class="cards4" role="group" aria-label="Tipo de juego">
            <ChoiceItems kind="pick" options={RIVALS} current={rival()} onPick={setRival} />
          </div>
        </Field>
        <Field label="Modo" hidden={tower()}>
          <div class="cards2" role="group" aria-label="Modo de juego">
            <ChoiceItems kind="pick" options={MODES} current={mode()} onPick={setMode} />
          </div>
          <Show when={doublesOffered()}>
            <div class="segmented nb-format" role="group" aria-label="Formato de la batalla">
              <ChoiceItems kind="seg" options={formats()} current={shownFormat()} onPick={setFormat} />
            </div>
            <p class="nb-note">{formatNote()}</p>
          </Show>
        </Field>
        <Field label="Compañeros" hidden={queueFormat() !== 'duo'}>
          <div class="segmented" role="group" aria-label="Con quién juegas">
            <ChoiceItems kind="seg" options={PARTNERS} current={partner()} onPick={setPartner} />
          </div>
          <p class="nb-note">{PARTNER_NOTES[partner()]}</p>
        </Field>
        <Field label="Jugadores" hidden={!tournament()}>
          <div class="segmented" role="group" aria-label="Jugadores del torneo">
            <ChoiceItems kind="seg" options={TOURNAMENT_SIZES} current={size()} onPick={setSize} />
          </div>
          <p class="nb-note">Llaves de eliminación directa. El dueño puede rellenar los asientos libres con IAs.</p>
        </Field>
        <Field label="Sala" hidden={rival() === 'ai' || tower() || queueing()}>
          <div class="segmented" role="group" aria-label="Tipo de sala">
            <ChoiceItems kind="seg" options={VISIBILITIES} current={visibility()} onPick={setVisibility} />
          </div>
          <p class="nb-note">{roomNote()}</p>
        </Field>
        <Field label="Dificultad" hidden={!(rival() === 'ai' || (tower() && !climb()))}>
          <div class="segmented" role="group" aria-label="Dificultad de la IA">
            <ChoiceItems kind="seg" options={aiLevels()} current={aiLevel()} onPick={setAiLevel} />
          </div>
          <p class="nb-note">{tower() ? TOWER_NOTES[aiLevel()] : AI_NOTES[aiLevel()][mode()]}</p>
        </Field>
        <Field label="Pisos" hidden={!tower() || Boolean(climb())}>
          <div class="segmented" role="group" aria-label="Pisos de la torre">
            <ChoiceItems kind="seg" options={TOWER_LENGTHS} current={towerLength()} onPick={setTowerLength} />
          </div>
          <p class="nb-note">Un gimnasio cada 5 pisos; cada 25, el Alto Mando y el campeón. La infinita sigue hasta que caigas.</p>
        </Field>
        <Field label="En curso" hidden={!tower() || !climb()}>
          <div class="nb-climb">
            <Show when={climb()}>
              {(running) => (
                <>
                  <Glyph name="flag" />
                  <span>
                    <b>
                      Subida en curso · piso {running().floor}
                      {running().length ? ` de ${running().length}` : ''}
                    </b>
                    <small>
                      {` ${AI_LABEL[running().difficulty]} · ${running().party.length} Pokémon · ${plural(running().cleared, 'piso superado', 'pisos superados')}`}
                    </small>
                  </span>
                </>
              )}
            </Show>
          </div>
        </Field>
        <button class="btn primary nb-start" disabled={starting()} onClick={createBattle}>
          <Glyph name={start()[0]} /> {start()[1]}
        </button>
      </div>
    </div>
  );
}
