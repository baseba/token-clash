import { For, Show } from 'solid-js';
import { AvatarPic } from '../../../../trainer/AvatarPic.tsx';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { TypeChip, typeColor } from '../../../../mon/TypeChips.tsx';
import { trainerShort } from '../../names.ts';
import { CATEGORY_ICON, moveDesc } from '../../../../details/format.ts';
import type { MoveView } from '../../../../api/mon.ts';
import { types } from '../../../../served.ts';
import type { BattleFighter, BattleFrame, BattleSide, Challenge } from '../battle.ts';
import type { Combat } from './engine/combat.ts';
import { flinchNote } from './engine/narration.ts';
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

function MoveInfo(props: { move: BattleFighter['moves'][number]; foe: BattleFighter }) {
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
      <Show when={attack()}>
        <EffectivenessTag effectiveness={types.effectiveness(props.move.type, props.foe.types)} />
      </Show>
      <Show when={(props.move as { aimable?: boolean }).aimable}>
        <span class="mv-aim">
          <Glyph name="target" /> Eliges sobre quién
        </span>
      </Show>
    </>
  );
}

function MoveButton(props: { move: MoveView & { aimable?: boolean }; index: number; fighter: BattleFighter; foe: BattleFighter; usable: boolean; onPick: () => void }) {
  const pp = () => (props.move.key === undefined ? undefined : props.fighter.pp?.[props.move.key]) ?? props.move.pp ?? 0;
  return (
    <button class={`move${pp() === 0 ? ' no-pp' : ''}`} data-tip={moveDesc(props.move)} data-tip-note={pp() === 0 ? 'Sin PP: no se puede usar.' : (flinchNote(props.move) ?? undefined)} disabled={!props.usable} onClick={() => props.onPick()}>
      <span class="mv">
        {props.move.name}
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

function WaitCard(props: { frame: BattleFrame; you: number; sent: string | null; foeName: string }) {
  const you = () => props.you;
  const state = () => props.frame.state;
  const waitingFor = () => (state().phase !== 'choose' && state().sides[1 - you()].mustSwitch ? `Esperando a que ${props.foeName} elija quién entra` : `Esperando a ${props.foeName}`);
  const chosenMove = () => {
    const active = state().sides[you()].team[state().sides[you()].active];
    return props.sent ? active?.moves?.find((move) => move.name === props.sent) : undefined;
  };
  const chosenTint = () => {
    const move = chosenMove();
    return move ? typeTint(move.type) : undefined;
  };
  return (
    <div class="wait-card">
      <Show
        when={props.sent}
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

function ChooseMoves(props: { combat: Combat; frame: BattleFrame; fighter: BattleFighter; foe: BattleFighter; onInfo: () => void }) {
  const moveSet = () => new Set(props.frame.actions.flatMap((action) => (action.type === 'move' ? [action.move] : [])));
  const aim = () => {
    const slot = props.combat.aiming();
    return slot !== null && moveSet().has(slot) ? { slot, move: props.fighter.moves[slot] } : null;
  };
  return (
    <Show
      when={aim()}
      fallback={
        <>
          <h2>{`¿Qué hace ${props.fighter.name}?`}</h2>
          <div class="moves">
            <For each={props.fighter.moves}>
              {(move, i) => (
                <MoveButton
                  move={move}
                  index={i()}
                  fighter={props.fighter}
                  foe={props.foe}
                  usable={moveSet().has(i())}
                  onPick={() => ((move as { aimable?: boolean }).aimable ? props.combat.aim(i()) : props.combat.act({ type: 'move', move: i() }, move.name))}
                />
              )}
            </For>
            <Show when={moveSet().has(-1)}>
              <button class="move struggle" onClick={() => props.combat.act({ type: 'move', move: -1 }, 'Forcejeo')}>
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

function ChooseAction(props: { combat: Combat; frame: BattleFrame; you: number; onInfo: () => void }) {
  const state = () => props.frame.state;
  const you = () => props.you;
  const fighter = () => state().sides[you()].team[state().sides[you()].active];
  const foe = () => state().sides[1 - you()].team[state().sides[1 - you()].active];
  const canSwitch = () => props.frame.actions.some((action) => action.type === 'switch');
  return (
    <>
      <Show when={state().phase === 'replace'}>
        <h2>{fighter().hp > 0 ? `${fighter().name} se retira. ¿Quién entra?` : `${fighter().name} no puede seguir. ¿Quién entra?`}</h2>
      </Show>
      <Show when={state().phase === 'switchout'}>
        <h2>{`${fighter().name} vuelve. ¿Quién entra en su lugar?`}</h2>
      </Show>
      <Show when={state().phase === 'choose'}>
        <ChooseMoves combat={props.combat} frame={props.frame} fighter={fighter()} foe={foe()} onInfo={props.onInfo} />
      </Show>
      <Show when={canSwitch() && state().phase !== 'choose'}>
        <p class="switch-hint forced">
          <Glyph name="arrow" /> Elige en el panel de tu equipo quién entra.
        </p>
      </Show>
    </>
  );
}

const seatOf = (frame: BattleFrame) => (frame.you === null ? null : { you: frame.you });

export function BattleControls(props: { challenge: Challenge; combat: Combat; class: string; onInfo: () => void }) {
  const Watching = () => <p class="pulse">Mirando el turno…</p>;
  return (
    <div class={props.class}>
      <Show when={props.combat.frame()}>
        {(frame) => (
          <Show when={frame().state.status !== 'finished'} fallback={<Show when={!props.combat.playing()} fallback={<Watching />}><PostBattle challenge={props.challenge} frame={frame()} /></Show>}>
            <Show when={seatOf(frame())} fallback={<WatchCard challenge={props.challenge} sides={frame().state.sides} />}>
              {(seat) => (
                <Show when={!props.combat.playing()} fallback={<Watching />}>
                  <Show
                    when={frame().actions.length && !props.combat.sent()}
                    fallback={<WaitCard frame={frame()} you={seat().you} sent={props.combat.sent()} foeName={trainerShort(frame().state.sides[1 - props.combat.mine()].name)} />}
                  >
                    <ChooseAction combat={props.combat} frame={frame()} you={seat().you} onInfo={props.onInfo} />
                  </Show>
                </Show>
              )}
            </Show>
          </Show>
        )}
      </Show>
    </div>
  );
}
