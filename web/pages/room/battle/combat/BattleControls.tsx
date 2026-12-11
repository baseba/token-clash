import { For, Show } from 'solid-js';
import { AvatarPic } from '../../../../trainer/AvatarPic.tsx';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { TypeChip, typeColor } from '../../../../mon/TypeChips.tsx';
import { trainerShort } from '../../names.ts';
import { CATEGORY_ICON, moveDesc } from '../../../../details/format.ts';
import type { MoveView } from '../../../../api/mon.ts';
import { types } from '../../../../served.ts';
import type { Aim, BattleAction, BattleFighter, BattleSide, Challenge, Position, SlotChoice } from '../battle.ts';
import { fighterAt, slotIndex, type BoardFrame } from './engine/board.ts';
import type { Combat, Picked } from './engine/combat.ts';
import { flinchNote } from './engine/narration.ts';
import { partnerOf, sideTitle, yourFightersDown, youSurrendered } from './duo.ts';
import { PostBattle } from './PostBattle.tsx';

const typeTint = (type: string | null | undefined) => ({ '--type': typeColor(type ?? '') });

function EffectivenessTag(props: { effectiveness: number }) {
  return (
    <Show when={props.effectiveness !== 1}>
      <Show when={props.effectiveness === 0} fallback={<span class={props.effectiveness > 1 ? 'tag-strong' : 'tag-weak'}>{`${props.effectiveness > 1 ? 'Fuerte' : 'Débil'} ×${props.effectiveness}`}</span>}>
        <span class="tag-weak">No afecta ×0</span>
      </Show>
    </Show>
  );
}

function MoveInfo(props: { move: BattleFighter['moves'][number]; foe: BattleFighter | null }) {
  const attack = () => props.move.category !== 'status';
  return (
    <>
      <span class="mv-power">
        <Glyph name={attack() ? (CATEGORY_ICON[props.move.category] ?? 'diamond') : CATEGORY_ICON.status} />
        <Show when={attack()} fallback=" Estado">
          {' '}
          <Show when={props.move.power} fallback="Especial">
            <span class="mv-label">Poder </span>
            {String(props.move.power)}
          </Show>
        </Show>
      </span>
      <span class="mv-accuracy">
        <Glyph name="target" />
        {` ${props.move.accuracy ? `${props.move.accuracy}%` : 'Siempre'}`}
      </span>
      <Show when={(props.move.priority ?? 0) > 0}>
        <span class="mv-priority">
          <Glyph name="bolt" />
          <span class="mv-label"> Va primero</span>
        </span>
      </Show>
      <Show when={attack() ? props.foe : null}>{(foe) => <EffectivenessTag effectiveness={types.effectiveness(props.move.type, foe().types)} />}</Show>
      <Show when={(props.move as { aimable?: boolean }).aimable}>
        <span class="mv-aim">
          <Glyph name="target" /> Eliges sobre quién
        </span>
      </Show>
    </>
  );
}

function MoveButton(props: { move: MoveView & { aimable?: boolean }; index: number; fighter: BattleFighter; foe: BattleFighter | null; usable: boolean; onPick: () => void }) {
  const pp = () => (props.move.key === undefined ? undefined : props.fighter.pp?.[props.move.key]) ?? props.move.pp ?? 0;
  return (
    <button class={`move${pp() === 0 ? ' no-pp' : ''}`} data-tip={moveDesc(props.move)} data-tip-note={pp() === 0 ? 'Sin PP: no se puede usar.' : props.move.doublesOnly && !props.usable ? 'Solo funciona en 2v2: aquí no se puede usar.' : (flinchNote(props.move) ?? undefined)} disabled={!props.usable} onClick={() => props.onPick()}>
      <span class="mv">
        {props.move.name}
        <Show when={props.move.doublesOnly}>
          <span class="chip doubles-only">Solo en 2v2</span>
        </Show>
        <small class={`pp${pp() <= Math.ceil((props.move.pp ?? 0) / 4) ? ' low' : ''}`}>{`PP ${pp()}/${props.move.pp}`}</small>
      </span>
      <span class="mi">
        <TypeChip type={props.move.type} />
        <MoveInfo move={props.move} foe={props.foe} />
      </span>
    </button>
  );
}

function WatchCard(props: { challenge: Challenge; sides: BattleSide[] }) {
  const Fighter = (fighter: { side: BattleSide }) => (
    <span class="watch-fighter">
      <AvatarPic avatar={fighter.side.avatar} size="md" frame={fighter.side.frame} />
      <b>{trainerShort(fighter.side.name)}</b>
    </span>
  );
  return (
    <div class="watch-card">
      <span class="watch-tag">
        <Glyph name="eye" /> Estás mirando
      </span>
      <div class="watch-match">
        <Fighter side={props.sides[0]} />
        <span class="watch-vs">vs</span>
        <Fighter side={props.sides[1]} />
      </div>
      <Show when={props.challenge.tournament}>
        {(tour) => (
          <span class="chip watch-round">
            <Glyph name="trophy" />
            {` ${tour().round}`}
          </span>
        )}
      </Show>
      <p class="watch-note">{props.challenge.tournament ? 'Cuando termine te llevamos a las llaves y a la siguiente pelea.' : 'Para pelear tú, busca rival desde el inicio.'}</p>
      <Show
        when={props.challenge.tournament}
        fallback={
          <a class="btn primary watch-action" href="/" data-link="">
            <Glyph name="home" /> Ir al inicio
          </a>
        }
      >
        {(tour) => (
          <a class="btn primary watch-action" href={`/t/${tour().id}`} data-link="">
            <Glyph name="trophy" /> Ver llaves
          </a>
        )}
      </Show>
    </div>
  );
}

function WaitCard(props: { frame: BoardFrame; you: number; sent: string | null; picks: Picked[]; foeName: string }) {
  const you = () => props.you;
  const state = () => props.frame.state;
  const waitingFor = () => {
    const partner = partnerOf(props.frame);
    if (partner?.owing && !partner.autopilot) return `Esperando a ${partner.name}`;
    return state().phase !== 'choose' && state().sides[1 - you()].slots.some((slot) => slot.mustSwitch) ? `Esperando a que ${props.foeName} elija quién entra` : `Esperando a ${props.foeName}`;
  };
  const chosenMove = () => {
    const pick = props.picks.length === 1 ? props.picks[0] : undefined;
    return props.sent && pick?.action.type === 'move' ? fighterAt(state(), pick.at)?.moves?.[pick.action.move] : undefined;
  };
  const chosenTint = () => {
    const move = chosenMove();
    return move ? typeTint(move.type) : undefined;
  };
  return (
    <div class="wait-card">
      <Show
        when={props.picks.length > 1 ? null : props.sent}
        fallback={
          <Show
            when={props.picks.length > 1}
            fallback={
              <Show when={props.frame.forced}>
                <div class="wait-choice switch">
                  <small>Este turno</small>
                  <span class="wait-move">
                    <b>Sigue con su movimiento</b>
                  </span>
                </div>
              </Show>
            }
          >
            <div class="wait-choice switch">
              <small>Tus elecciones</small>
              <For each={props.picks}>
                {(pick) => (
                  <span class="wait-move">
                    <b>{pick.label}</b>
                  </span>
                )}
              </For>
            </div>
          </Show>
        }
      >
        {(sent) => (
          <div class={`wait-choice${chosenMove() ? '' : ' switch'}`} style={chosenTint()}>
            <small>Tu elección</small>
            <span class="wait-move">
              <Show when={!chosenMove()}>
                <Glyph name="repeat" />
              </Show>
              <b>{chosenMove() ? sent() : sent().charAt(0).toUpperCase() + sent().slice(1)}</b>
              <Show when={chosenMove()}>
                {(move) => (
                  <span class="type-badge" style={typeTint(move().type)}>
                    {types.typeLabel(move().type)}
                  </span>
                )}
              </Show>
            </span>
          </div>
        )}
      </Show>
      <p class="wait-status" role="status">
        <span class="wait-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        {waitingFor()}
      </p>
    </div>
  );
}

interface Chooser {
  combat: Combat;
  frame: BoardFrame;
  choice: SlotChoice;
  fighter: BattleFighter;
  onInfo: () => void;
}

const aimRole = (option: Position, at: Position): string => (option.side !== at.side ? 'Rival' : option.slot === at.slot ? 'Tu Pokémon' : 'Aliado');

function AimPicker(props: Chooser & { aim: Aim; move: MoveView }) {
  const targetOf = (option: Position) => {
    const side = props.frame.state.sides[option.side];
    return side?.team[side.slots[option.slot]?.fighter ?? side.active];
  };
  return (
    <>
      <h2>{`¿A quién apunta ${props.fighter.name} con ${props.move.name}?`}</h2>
      <div class="moves aim-options">
        <For each={props.aim.options}>
          {(option) => (
            <button
              class={`move aim-option${option.side === props.choice.at.side ? ' ally' : ' foe'}`}
              onClick={() => props.combat.aimOn(option)}
            >
              <span class="mv">{targetOf(option)?.name ?? '?'}</span>
              <span class="mi">
                <span>{aimRole(option, props.choice.at)}</span>
                <Show when={props.move.category !== 'status' && option.side !== props.choice.at.side ? targetOf(option) : undefined}>
                  {(target) => <EffectivenessTag effectiveness={types.effectiveness(props.move.type, target().types)} />}
                </Show>
              </span>
            </button>
          )}
        </For>
      </div>
      <p class="aim-hint muted small">También puedes tocarlo en el campo.</p>
      <button class="btn" onClick={() => props.combat.aim(null)}>
        Volver
      </button>
    </>
  );
}

function MoveList(props: { fighter: BattleFighter; foe: BattleFighter | null; usable: ReadonlySet<number>; struggle: string; onPick: (index: number, move: MoveView & { aimable?: boolean }) => void; onAct: (action: BattleAction, label: string) => void; onInfo: () => void }) {
  return (
    <>
      <h2>{`¿Qué hace ${props.fighter.name}?`}</h2>
      <div class="moves">
        <For each={props.fighter.moves}>{(move, i) => <MoveButton move={move} index={i()} fighter={props.fighter} foe={props.foe} usable={props.usable.has(i())} onPick={() => props.onPick(i(), move)} />}</For>
        <Show when={props.usable.has(-1)}>
          <button class="move struggle" onClick={() => props.onAct({ type: 'move', move: -1 }, props.struggle)}>
            <span class="mv">Forcejeo</span>
            <span class="mi">
              <span>Sin PP: daña al rival y a ti</span>
            </span>
          </button>
        </Show>
      </div>
      <div class="controls-foot">
        <button type="button" class="btn sm ghost" onClick={() => props.onInfo()}>
          <Glyph name="info" /> Qué hace cada movimiento
        </button>
      </div>
    </>
  );
}

const usableMoves = (choice: SlotChoice): ReadonlySet<number> => new Set(choice.actions.flatMap((action) => (action.type === 'move' ? [action.move] : [])));

function DoublesMoves(props: Chooser) {
  const aimOf = (move: number) => props.choice.aims.find((aim) => aim.move === move);
  const aiming = () => {
    const move = props.combat.aiming();
    const aim = move === null ? undefined : aimOf(move);
    return aim ? { aim, move: props.fighter.moves[aim.move] } : null;
  };
  return (
    <Show
      when={aiming()}
      fallback={
        <MoveList
          fighter={props.fighter}
          foe={null}
          usable={usableMoves(props.choice)}
          struggle={`${props.fighter.name}: Forcejeo`}
          onPick={(index, move) => (aimOf(index) ? props.combat.aim(index) : props.combat.act({ type: 'move', move: index }, `${props.fighter.name}: ${move.name}`))}
          onAct={props.combat.act}
          onInfo={props.onInfo}
        />
      }
    >
      {(shown) => <AimPicker {...props} aim={shown().aim} move={shown().move} />}
    </Show>
  );
}

function ChooseMoves(props: Chooser & { foe: BattleFighter }) {
  const aim = () => {
    const slot = props.combat.aiming();
    return slot !== null && usableMoves(props.choice).has(slot) ? { slot, move: props.fighter.moves[slot] } : null;
  };
  return (
    <Show
      when={aim()}
      fallback={
        <MoveList
          fighter={props.fighter}
          foe={props.foe}
          usable={usableMoves(props.choice)}
          struggle="Forcejeo"
          onPick={(index, move) => (move.aimable ? props.combat.aim(index) : props.combat.act({ type: 'move', move: index }, move.name))}
          onAct={props.combat.act}
          onInfo={props.onInfo}
        />
      }
    >
      {(target) => (
        <>
          <h2>{`¿Sobre quién usa ${props.fighter.name} ${target().move.name}?`}</h2>
          <div class="moves">
            <For each={[{ target: 'self' as const, who: props.fighter, note: 'Tu Pokémon' }, { target: 'foe' as const, who: props.foe, note: 'Rival' }]}>
              {(option) => (
                <button class="move" onClick={() => props.combat.act({ type: 'move', move: target().slot, target: option.target }, `${target().move.name} sobre ${option.who.name}`)}>
                  <span class="mv">{option.who.name}</span>
                  <span class="mi">{option.note}</span>
                </button>
              )}
            </For>
          </div>
          <button class="btn" onClick={() => props.combat.aim(null)}>
            Volver
          </button>
        </>
      )}
    </Show>
  );
}

function SlotSteps(props: { combat: Combat; frame: BoardFrame; fighter: BattleFighter }) {
  const picked = () => props.combat.picked();
  return (
    <div class="slot-steps">
      <span class="slot-step">{`${picked().length + 1} de ${props.frame.choices.length} · ${props.fighter.name}`}</span>
      <Show when={picked().at(-1)}>
        {(previous) => (
          <button type="button" class="btn sm ghost slot-back" onClick={() => props.combat.back()}>
            {`← Atrás · ${previous().label}`}
          </button>
        )}
      </Show>
    </div>
  );
}

function ChooseAction(props: { combat: Combat; frame: BoardFrame; choice: SlotChoice; onInfo: () => void }) {
  const state = () => props.frame.state;
  const at = () => props.choice.at;
  const fighter = () => fighterAt(state(), { side: at().side, slot: slotIndex(at().slot) }) ?? state().sides[at().side].team[state().sides[at().side].active];
  const foe = () => state().sides[1 - at().side].team[state().sides[1 - at().side].active];
  const doubles = () => state().slots === 2;
  const canSwitch = () => props.choice.actions.some((action) => action.type === 'switch');
  return (
    <>
      <Show when={doubles() && props.frame.choices.length > 1}>
        <SlotSteps combat={props.combat} frame={props.frame} fighter={fighter()} />
      </Show>
      <Show when={state().phase === 'replace'}>
        <h2>{fighter().hp > 0 ? `${fighter().name} se retira. ¿Quién entra?` : `${fighter().name} no puede seguir. ¿Quién entra?`}</h2>
      </Show>
      <Show when={state().phase === 'switchout'}>
        <h2>{`${fighter().name} vuelve. ¿Quién entra en su lugar?`}</h2>
      </Show>
      <Show when={state().phase === 'choose'}>
        <Show when={doubles()} fallback={<ChooseMoves combat={props.combat} frame={props.frame} choice={props.choice} fighter={fighter()} foe={foe()} onInfo={props.onInfo} />}>
          <DoublesMoves combat={props.combat} frame={props.frame} choice={props.choice} fighter={fighter()} onInfo={props.onInfo} />
        </Show>
      </Show>
      <Show when={canSwitch() && state().phase !== 'choose'}>
        <p class="switch-hint forced">
          <Glyph name="arrow" /> Elige en el panel de tu equipo quién entra.
        </p>
      </Show>
    </>
  );
}

const seatOf = (frame: BoardFrame) => (frame.you === null ? null : { you: frame.you });

function duoNote(frame: BoardFrame): string | null {
  const partner = partnerOf(frame);
  if (!partner) return null;
  if (yourFightersDown(frame)) return `Tus Pokémon cayeron: ahora todo depende de ${partner.name}. Puedes seguir mirando la pelea.`;
  if (partner.autopilot) return `${partner.name} se desconectó: la IA juega su parte hasta que vuelva.`;
  if (partner.away) return `${partner.name} se desconectó: si no vuelve pronto, la IA juega su parte.`;
  const voted = youSurrendered(frame);
  if (partner.surrendered && !voted) return `${partner.name} quiere rendirse. Si tú también te rindes, pierden la pelea.`;
  if (voted && !partner.surrendered) return `Pediste rendirte: falta que ${partner.name} acepte.`;
  return null;
}

export function BattleControls(props: { challenge: Challenge; combat: Combat; class: string; onInfo: () => void }) {
  const Watching = () => <p class="pulse">Mirando el turno…</p>;
  return (
    <div class={props.class}>
      <Show when={props.combat.frame()}>
        {(frame) => (
          <Show when={frame().state.status !== 'finished'} fallback={<Show when={!props.combat.playing()} fallback={<Watching />}><PostBattle challenge={props.challenge} frame={frame()} /></Show>}>
            <Show when={seatOf(frame())} fallback={<WatchCard challenge={props.challenge} sides={frame().state.sides} />}>
              {(seat) => (
                <>
                <Show when={duoNote(frame())}>
                  {(note) => (
                    <p class="duo-note" role="status">
                      <Glyph name="users" /> {note()}
                    </p>
                  )}
                </Show>
                <Show when={!props.combat.playing()} fallback={<Watching />}>
                  <Show
                    when={props.combat.sent() ? null : props.combat.choice()}
                    fallback={<WaitCard frame={frame()} you={seat().you} sent={props.combat.sent()} picks={props.combat.sentPicks()} foeName={frame().duo ? sideTitle(frame(), 1 - props.combat.mine()) : trainerShort(frame().state.sides[1 - props.combat.mine()].name)} />}
                  >
                    {(choice) => <ChooseAction combat={props.combat} frame={frame()} choice={choice()} onInfo={props.onInfo} />}
                  </Show>
                </Show>
                </>
              )}
            </Show>
          </Show>
        )}
      </Show>
    </div>
  );
}
