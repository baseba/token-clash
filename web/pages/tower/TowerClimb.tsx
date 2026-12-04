import { createSignal, flush, For, getOwner, Show, untrack, runWithOwner } from 'solid-js';
import { Portal, type JSX } from '@solidjs/web';
import { useNavigate } from '@solidjs/router';
import { AvatarPic, TrainerImg } from '../../trainer/AvatarPic.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import { SayBox, TYPE_STEP_MS } from '../../ui/SayBox.tsx';
import { TypeChips } from '../../mon/TypeChips.tsx';
import { BATTLE_SIZE } from '../../lib/battle.ts';
import { reducedMotion, wait } from '../../lib/motion.ts';
import { overworld } from '../../served.ts';
import { FLOOR_ICON, floorKindLabel, leftBehind, levelsLabel, matchupAgainst, PARTY_LIMIT, playerOverworld, rememberEntry, setEntrance, takeEntrance, joinNames, type Foe, type Room, type TowerRun } from './tower.ts';
import { floorCast, forkExits, type Cast } from './tower-map.ts';
import type { Tower } from './tower-store.ts';
import { confirmDialog } from './TowerDialog.tsx';
import { PartyCell } from './team/TowerMonCard.tsx';
import { RestPanel } from './TowerPanels.tsx';
import { TeamRows, TeamStrip } from './team/TowerTeam.tsx';
import { TowerFloors, TowerTop } from './TowerTop.tsx';

const TALK_MIN_MS = 2000;
const TALK_READ_MS = 900;
const ROOM_BUTTONS = '.tw-room, .tw-sign';

interface Talk {
  speaker: string;
  text: string;
  mini: string;
  onDone: () => void;
}

const setRoomButtons = (disabled: boolean) =>
  document.querySelectorAll<HTMLButtonElement>(ROOM_BUTTONS).forEach((button) => {
    button.disabled = disabled;
  });

function MatchLine(props: { tone: string; label: string; list: string[] }) {
  return (
    <div class="tw-match-line">
      <span class={`tw-tag ${props.tone}`}>{props.label}</span>
      <Show when={props.list.length} fallback={<span class="muted">Nadie</span>}>
        <span>{joinNames(props.list)}</span>
      </Show>
    </div>
  );
}

function NextBattle(props: { run: TowerRun; foe: Foe; children: JSX.Element }) {
  const floor = () => props.run.current;
  const yours = () => {
    const levels = props.run.party.map((mon) => mon.level);
    return Math.min(...levels) === Math.max(...levels) ? `Nv ${levels[0]}` : `Nv ${Math.min(...levels)} a ${Math.max(...levels)}`;
  };
  const matchup = () => (floor().types.length ? matchupAgainst(props.run.party, floor().types) : null);
  return (
    <div class="tw-panel">
      <div class="tw-foe-head">
        <AvatarPic avatar={props.foe.key} size="md" />
        <div>
          <span class="tw-kind">
            <Glyph name={FLOOR_ICON[floor().kind]} />
            {` ${floorKindLabel(floor())}`}
          </span>
          <h2>{`${props.foe.title} ${props.foe.name}`}</h2>
        </div>
      </div>
      <div class="tw-facts">
        <div>
          <small>Tema</small>
          <span>
            <Show when={floor().types.length} fallback="Variado">
              <TypeChips types={floor().types} />
            </Show>
          </span>
        </div>
        <div>
          <small>Nivel</small>
          <b>{levelsLabel(floor().levels, floor().level)}</b>
        </div>
        <div>
          <small>Tuyos</small>
          <b>{yours()}</b>
          <small>{`tope ${props.run.cap}`}</small>
        </div>
        <div data-tip={`Al empezar eliges ${BATTLE_SIZE} de tu equipo y el rival ${BATTLE_SIZE} de los suyos.`}>
          <small>Trae</small>
          <b>{`${floor().teamSize} Poké.`}</b>
          <Show when={floor().trained}>
            <small class="tw-warn">entrenados</small>
          </Show>
        </div>
      </div>
      <Show when={matchup()}>
        {(lines) => (
          <div class="tw-match">
            <MatchLine tone="good" label="Le ganan" list={lines().strong} />
            <MatchLine tone="bad" label="Sufren" list={lines().weak} />
          </div>
        )}
      </Show>
      {props.children}
    </div>
  );
}

function roomSprite(key: string): HTMLCanvasElement {
  const sprite = overworld.overworldSprite(key, { facing: 'down', scale: 1, cls: 'tw-room-mini' });
  sprite.style.removeProperty('width');
  sprite.style.removeProperty('height');
  return sprite;
}

function RoomRow(props: { room: Room; onPick: () => void }) {
  return (
    <button type="button" class={`tw-reward tw-room room-${props.room.kind}`} onClick={() => props.onPick()}>
      <Show
        when={props.room.foe}
        keyed
        fallback={
          <span class="tw-room-icon">
            <Glyph name={props.room.icon} />
          </span>
        }
      >
        {(foe) => roomSprite(foe.key)}
      </Show>
      <div>
        <b>
          {props.room.label}
          <Show when={props.room.foe}>{(foe) => <span class="tw-room-who">{` · ${foe().title} ${foe().name}`}</span>}</Show>
        </b>
        <Show when={props.room.foe}>
          <span class="tw-room-meta">
            <TypeChips types={props.room.types ?? []} />
            {` ${levelsLabel(props.room.levels, props.room.level)} · ${props.room.teamSize} Pokémon${props.room.trained ? ' · entrenados' : ''}`}
          </span>
        </Show>
        <small>{props.room.hint}</small>
      </div>
    </button>
  );
}

export function TowerClimb(props: { tower: Tower; run: TowerRun }) {
  const tower = untrack(() => props.tower);
  const run = untrack(() => props.run);
  const navigate = useNavigate();
  const owner = getOwner();
  const choosing = run.status === 'climbing' && run.rooms.length > 0;
  const resting = run.status === 'resting';
  const cast: Cast = floorCast(run, takeEntrance(), tower.cast());
  tower.setCast(cast);
  overworld.preloadOverworlds([playerOverworld(), ...run.rooms.map((room) => room.foe?.key), ...run.trail.map((step) => step.foe?.key)]);
  const [talk, setTalk] = createSignal<Talk | null>(null);
  let sayslot!: HTMLDivElement;

  const takeRoom = async (room: Room, body: Record<string, string>) => {
    setRoomButtons(true);
    const index = run.rooms.findIndex((option) => option.kind === room.kind);
    const exit = forkExits(run.rooms.length)[index];
    if (exit) rememberEntry(run.id, `${run.floor}:floor`, exit.side === 'up' ? exit.col : exit.side === 'left' ? 'right' : 'left');
    if (!reducedMotion()) await cast.takeExit(index);
    if (!tower.alive()) return;
    setEntrance('fromBelow');
    if (await tower.call(null, '/api/tower/room', { body })) return;
    setEntrance(null);
    setRoomButtons(false);
  };

  const chooseRoom = (room: Room) => {
    if (room.kind !== 'deal') return void takeRoom(room, { room: room.kind });
    tower.openDialog({
      title: 'Pacto oscuro',
      body: (close) => (
        <>
          <p>Una figura en la sombra ofrece premios épicos… a cambio de uno de tu equipo. Se irá para siempre.</p>
          <div class="party-row">
            <For each={run.party}>
              {(mon) => (
                <PartyCell
                  mon={mon}
                  onPick={() => {
                    close();
                    tower.openDialog(
                      confirmDialog({
                        title: `¿Entregar a ${mon.name}?`,
                        text: `${mon.name} deja tu equipo para siempre a cambio de los premios del pacto.`,
                        stay: 'Mejor no',
                        go: `Entregar a ${mon.name}`,
                        onGo: () => void takeRoom(room, { room: 'deal', release: mon.uid }),
                      }),
                    );
                  }}
                />
              )}
            </For>
          </div>
        </>
      ),
    });
  };

  const walkUp = async (button: HTMLButtonElement) => {
    button.disabled = true;
    const exit = cast.ways?.upTo;
    if (exit != null) for (const map of ['fork', 'floor']) rememberEntry(run.id, `${run.floor}:${map}`, exit);
    if (!reducedMotion()) await cast.leave();
    if (!tower.alive()) return;
    setEntrance('fromBelow');
    if (!(await tower.call(button, '/api/tower/move-on'))) setEntrance(null);
  };

  const moveOn = (button: HTMLButtonElement) => {
    const lost = leftBehind(run);
    if (!lost) return void walkUp(button);
    tower.openDialog(confirmDialog({ title: '¿Subir sin elegir?', text: `Todavía tienes ${lost}. Si subes ahora, no hay vuelta atrás.`, stay: 'Volver a elegir', go: 'Subir igual', onGo: () => void walkUp(button) }));
  };

  const startFight = async (button: HTMLButtonElement, foe: Foe) => {
    const floor = run.current;
    const name = `${foe.title} ${foe.name}`;
    button.disabled = true;
    if (!run.challengeId && !reducedMotion()) {
      await cast.approach();
      if (!tower.alive()) return;
      const talked = new Promise<void>((resolve) => setTalk({ speaker: name, text: floor.lines.hello, mini: foe.key, onDone: resolve }));
      flush();
      sayslot.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      await Promise.race([talked.then(() => wait(TALK_READ_MS)), wait(TALK_MIN_MS + floor.lines.hello.length * TYPE_STEP_MS)]);
      if (!tower.alive()) return;
      if (floor.kind !== 'trainer') await cast.showdown(runWithOwner(owner, () => <TrainerImg trainer={foe.key} class="tw-vs-pic" />) as Node, name);
      if (!tower.alive()) return;
      await cast.closeIn();
      if (!tower.alive()) return;
    }
    const response = await tower.call(button, '/api/tower/fight', { render: false });
    if (!response || !tower.alive()) return;
    setEntrance('battle');
    navigate(`/b/${response.challengeId}`);
  };

  const waiting = run.picks > 0 && run.rewards.length > 0;
  const nextFoe = run.current.foe;
  const main = () => {
    if (choosing)
      return (
        <div class="tw-panel">
          <h2>El camino se divide</h2>
          <p class="nb-note">Cada camino trae un rival o un premio distinto. Lo que no tomes no vuelve.</p>
          <div class="tw-choices">
            <For each={run.rooms}>{(room) => <RoomRow room={room} onPick={() => chooseRoom(room)} />}</For>
          </div>
        </div>
      );
    if (resting)
      return (
        <div class="tw-panel">
          <RestPanel tower={tower} run={run} />
          <button class={`btn ${waiting ? 'ghost' : 'primary'} block tw-cta`} onClick={(event) => moveOn(event.currentTarget)}>
            <Glyph name="arrow" />
            {waiting ? ' Subir sin premio' : ` Subir al piso ${run.floor}`}
          </button>
        </div>
      );
    if (!nextFoe) return null;
    return (
      <NextBattle run={run} foe={nextFoe}>
        <button class="btn primary block tw-cta" onClick={(event) => void startFight(event.currentTarget, nextFoe)}>
          <Glyph name="swords" />
          {run.challengeId ? ' Volver a la pelea' : ' ¡A pelear!'}
        </button>
      </NextBattle>
    );
  };

  return (
    <section class="tw-page">
      <TowerTop tower={tower} run={run} />
      {cast.el}
      <Show when={choosing}>
        <Portal mount={cast.el}>
          <For each={forkExits(run.rooms.length)}>
            {(exit, i) => (
              <button
                type="button"
                class={`tw-sign tw-sign-${exit.side} room-${run.rooms[i()].kind}`}
                style={{ '--x': String(exit.col), '--y': String(exit.row) }}
                data-tip={run.rooms[i()].label}
                aria-label={run.rooms[i()].label}
                onClick={() => chooseRoom(run.rooms[i()])}
              >
                <Glyph name={run.rooms[i()].icon} />
              </button>
            )}
          </For>
        </Portal>
      </Show>
      <div ref={sayslot} class="tw-say-slot">
        <Show when={talk()} keyed>
          {(shown) => <SayBox speaker={shown.speaker} text={shown.text} mini={shown.mini} onDone={shown.onDone} />}
        </Show>
      </div>
      <div class="tw-cols">
        <div class="card tw-main">{main()}</div>
        <div class="tw-side">
          <div class="tw-mobile-only">
            <TeamStrip tower={tower} run={run} />
          </div>
          <div class="card tw-desk-only tw-left">
            <div class="tw-panel-head">
              <h2>Tu equipo</h2>
              <span class="party-count">{`${run.party.length}/${PARTY_LIMIT}`}</span>
            </div>
            <TeamRows tower={tower} run={run} />
          </div>
          <div class="card tw-desk-only tw-right">
            <h2>La torre</h2>
            <TowerFloors run={run} ahead={5} />
          </div>
        </div>
      </div>
    </section>
  );
}
