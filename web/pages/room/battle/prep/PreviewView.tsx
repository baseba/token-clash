import { createEffect, createMemo, For, onSettled, Repeat, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { PlayerPill } from '../../PlayerPill.tsx';
import { DIE_FACES, type PrepSide, type PreviewFrame } from '../battle.ts';
import { foePartyOf, partnerSeats, rivalSeats, seatsOn, shownOrder, sideStatus, slotNote } from './prep.ts';
import type { Prep } from './prep-state.ts';
import { PrepInfoCard } from './PrepInfoCard.tsx';
import { PrepSlot } from './PrepSlot.tsx';

function RerollChip(props: { random: boolean; side: PrepSide }) {
  return (
    <span class={`chip reroll-chip${props.side.rerolled != null ? ' used' : ''}`} hidden={!props.random || (!props.side.canReroll && props.side.rerolled == null)}>
      <Glyph name="dice" />
      {props.side.rerolled != null ? ' Re-roll usado' : ' 1 re-roll'}
    </span>
  );
}

function SideStatus(props: { status: string; side: PrepSide }) {
  return (
    <span>
      <Show when={props.status === 'roll'}>
        <span class="muted small pulse">
          <Glyph name="dice" /> Sorteando…
        </span>
      </Show>
      <Show when={props.status === 'revealed'}>
        <span class="chip ready-chip">
          <Glyph name="eye" /> {`Eligió estos ${props.side.needed}`}
        </span>
      </Show>
      <Show when={props.status === 'ready'}>
        <span class="chip ready-chip">✓ Listo</span>
      </Show>
      <Show when={props.status.startsWith('picking')}>
        <span class="muted small pulse">{props.side.draft ? `Eligiendo… ${props.side.draft.length}/${props.side.needed}` : 'Eligiendo…'}</span>
      </Show>
    </span>
  );
}

function SeenSide(props: { prep: Prep; frame: () => PreviewFrame; side: number; title: JSX.Element; rival?: boolean; partner?: boolean }) {
  const sideOf = () => props.frame().preview.sides[props.side];
  const status = createMemo(() => sideStatus(sideOf(), props.prep.rollingOn(props.side)));
  const look = (index: number) => () => {
    const { order, drafting } = shownOrder(sideOf());
    const at = order ? order.indexOf(index) : -1;
    return { chosen: at >= 0 && !drafting, drafting: at >= 0 && drafting, benched: Boolean(sideOf().picks) && at < 0, order: at };
  };
  return (
    <div class={`card prep-side${props.rival ? ' rival' : ''}${props.partner ? ' partner' : ''}`}>
      <div class="row between">
        <h2 class="with-avatar">{props.title}</h2>
        <span class="row prep-chips">
          <RerollChip random={props.frame().preview.mode === 'random'} side={sideOf()} />
          <SideStatus status={status()} side={sideOf()} />
        </span>
      </div>
      <div class="prep-grid">
        <Repeat count={sideOf().party.length}>{(index) => <PrepSlot prep={props.prep} frame={props.frame} side={props.side} index={index} own={false} look={look(index)} />}</Repeat>
      </div>
    </div>
  );
}

function RerollNote(props: { prep: Prep; random: boolean; own: PrepSide; you: number }) {
  return (
    <p class={`reroll-note${props.own.rerolled != null ? ' used' : ''}`} hidden={!props.random || (!props.own.canReroll && props.own.rerolled == null) || props.prep.rollingOn(props.you)}>
      <Glyph name="dice" />
      <Show
        when={props.own.rerolled != null}
        fallback={
          <span>
            <b> Tienes 1 re-roll, el único de esta preparación.</b> Toca un Pokémon y cámbialo por otro de los dados. Tu rival verá que lo usaste.
          </span>
        }
      >
        <span>
          <b> Ya usaste tu re-roll.</b> Era el único de esta preparación.
        </span>
      </Show>
    </p>
  );
}

function MySide(props: { prep: Prep; frame: () => PreviewFrame; you: number }) {
  const own = () => props.frame().preview.sides[props.you];
  const others = () => props.frame().preview.sides.filter((_, seat) => seat !== props.you);
  const rollingMe = () => props.prep.rollingOn(props.you);
  const done = () => own().ready || props.prep.sent();
  const chosen = () => own().picks ?? props.prep.picks();
  const look = (index: number) => () => {
    const at = chosen().indexOf(index);
    return { chosen: at >= 0, benched: done() && at < 0, order: at, disabled: done() || rollingMe() };
  };
  const footNote = () => {
    if (rollingMe()) return 'Los dados están rodando…';
    const late = props.frame().preview.revealed ? undefined : others().find((side) => !side.ready);
    if (late) return `Esperando a ${late.name}…`;
    return others().length > 1 ? '¡Todos eligieron! La batalla parte en segundos.' : '¡Los dos eligieron! La batalla parte en segundos.';
  };
  return (
    <div class="card prep-side mine">
      <div class="with-avatar">
        <PlayerPill side={own()} by="me" you />
        <h2>
          <Show when={rollingMe()} fallback={done() ? 'Tu equipo para esta pelea' : `Elige ${own().needed} de tus ${own().party.length}`}>
            <Glyph name="dice" /> Lanzando los dados…
          </Show>
        </h2>
      </div>
      <p class="muted small">{rollingMe() ? 'Sorteando Pokémon, movimientos y habilidades de tu colección.' : done() ? 'El primero sale a pelear.' : 'Toca uno para ver qué hace y elegirlo. El primero que elijas sale a pelear.'}</p>
      <RerollNote prep={props.prep} random={props.frame().preview.mode === 'random'} own={own()} you={props.you} />
      <div class="prep-grid">
        <Repeat count={own().party.length}>{(index) => <PrepSlot prep={props.prep} frame={props.frame} side={props.you} index={index} own look={look(index)} />}</Repeat>
      </div>
      <div class="prep-foot">
        <Show when={!rollingMe() && !done()} fallback={<p class="pulse">{footNote()}</p>}>
          <button type="button" class="btn primary" disabled={props.prep.picks().length !== own().needed || props.prep.rolling()} onClick={() => props.prep.confirm()}>
            {props.prep.picks().length < own().needed ? `Elige ${own().needed} · ${props.prep.picks().length}/${own().needed}` : 'Continuar'}
          </button>
        </Show>
      </div>
    </div>
  );
}

function PrepAction(props: { prep: Prep; frame: () => PreviewFrame; you: number; index: number; close: () => void }) {
  const own = () => props.frame().preview.sides[props.you];
  const order = () => props.prep.picks().indexOf(props.index);
  const pick = () => {
    props.prep.choose(props.index, own().needed);
    props.close();
  };
  return (
    <Show
      when={!props.prep.sent() && !own().ready}
      fallback={
        <button type="button" class="btn" disabled>
          Ya confirmaste tu equipo
        </button>
      }
    >
      <Show
        when={!props.prep.rollingOn(props.you)}
        fallback={
          <button type="button" class="btn" disabled>
            Espera a que terminen los dados
          </button>
        }
      >
        <Show
          when={order() < 0}
          fallback={
            <button type="button" class="btn" onClick={pick}>
              {`Quitar del equipo (sale ${order() + 1}º)`}
            </button>
          }
        >
          <Show
            when={props.prep.picks().length < own().needed}
            fallback={
              <button type="button" class="btn" disabled>
                {`Ya elegiste ${own().needed}: quita uno primero`}
              </button>
            }
          >
            <button type="button" class="btn primary" onClick={pick}>
              {`Elegir · sale ${props.prep.picks().length + 1}º`}
            </button>
          </Show>
        </Show>
        <Show when={own().canReroll}>
          <button
            type="button"
            class="btn reroll-btn"
            onClick={() => {
              props.prep.rerollSlot(props.index);
              props.close();
            }}
          >
            <Glyph name="dice" /> Usar mi único re-roll en este Pokémon
          </button>
        </Show>
      </Show>
    </Show>
  );
}

function PrepInfoDialog(props: { prep: Prep; frame: () => PreviewFrame }) {
  let dialog!: HTMLDialogElement;
  const close = () => dialog.close();
  createEffect(
    () => Boolean(props.prep.info()),
    (open) => {
      if (open && !dialog.open) dialog.showModal();
    },
  );
  return (
    <dialog ref={dialog} class="info-dlg" onClick={(event) => event.target === event.currentTarget && close()} onClose={() => props.prep.closeInfo()}>
      <Show when={props.prep.info()}>
        {(target) => {
          const fighter = () => props.frame().preview.sides[target().side]?.party[target().slot] ?? target().fighter;
          const pickable = createMemo(
            () => {
              const index = target().index;
              const you = props.frame().you;
              return index !== null && you !== null ? { index, you } : null;
            },
            { equals: (a, b) => a?.index === b?.index && a?.you === b?.you },
          );
          const action = createMemo(() => {
            const chosen = pickable();
            return chosen ? <PrepAction prep={props.prep} frame={props.frame} you={chosen.you} index={chosen.index} close={close} /> : undefined;
          });
          return (
            <PrepInfoCard
              fighter={fighter()}
              own={Boolean(fighter().moves)}
              foes={foePartyOf(props.frame().preview, target().side)}
              close={close}
              action={action()}
            />
          );
        }}
      </Show>
    </dialog>
  );
}

export function PreviewView(props: { prep: Prep }) {
  const prep = untrack(() => props.prep);
  const frame = prep.frame;
  const watching = () => frame().you === null;
  const yourSlotNote = () => {
    const shown = seat();
    return shown ? slotNote(frame().preview, shown.you) : null;
  };
  const seat = () => {
    const you = frame().you;
    return you === null ? null : { you };
  };
  const timerStyle = () => {
    const timer = prep.timer();
    return timer ? { width: timer.width } : undefined;
  };
  onSettled(() => prep.enter());
  return (
    <>
      <div class="status-line">
        <b>
          <Glyph name={watching() ? 'eye' : 'swords'} />
          {watching() ? (frame().preview.revealed ? ' Elecciones reveladas' : ' Preparación de batalla · eligiendo') : frame().preview.revealed ? ' ¡Todo listo!' : ' Preparación de batalla'}
        </b>
        <span class={`timer${prep.timer()?.urgent ? ' urgent' : ''}`}>
          <Show when={prep.timer()}>
            {(timer) => (
              <>
                <Glyph name="clock" />
                {` ${timer().seconds}s`}
              </>
            )}
          </Show>
        </span>
      </div>
      <div class="prep-timer">
        <i style={timerStyle()} />
      </div>
      <Show when={yourSlotNote()}>
        {(note) => (
          <p class="duo-note prep-duo-note" role="note">
            <Glyph name="users" /> {note()}
          </p>
        )}
      </Show>
      <div ref={(element) => prep.attachRoot(element)} class={`prep${frame().preview.sides.length > 2 ? ' duo' : ''}${prep.rolling() ? ' rolling' : ''}${frame().preview.revealed ? ' is-revealed' : ''}`}>
        <Show
          when={seat()}
          fallback={
            <>
              <For each={seatsOn(frame().preview, 0)}>{(seen) => <SeenSide prep={prep} frame={frame} side={seen} title={<PlayerPill side={frame().preview.sides[seen]} by="me" />} />}</For>
              <div class="vs-mark">VS</div>
              <For each={seatsOn(frame().preview, 1)}>{(seen) => <SeenSide prep={prep} frame={frame} side={seen} title={<PlayerPill side={frame().preview.sides[seen]} by="foe" />} />}</For>
            </>
          }
        >
          {(shown) => (
            <>
              <MySide prep={prep} frame={frame} you={shown().you} />
              <For each={partnerSeats(frame().preview, shown().you)}>{(partner) => <SeenSide prep={prep} frame={frame} side={partner} title={<PlayerPill side={frame().preview.sides[partner]} by="me" />} partner />}</For>
              <div class="vs-mark">VS</div>
              <For each={rivalSeats(frame().preview, shown().you)}>{(rival) => <SeenSide prep={prep} frame={frame} side={rival} title={<PlayerPill side={frame().preview.sides[rival]} by="foe" />} rival />}</For>
            </>
          )}
        </Show>
        <For each={prep.banners()}>
          {(banner) => (
            <div class={`reroll-banner${banner.yours ? ' mine' : ''}`} role="status" aria-live="polite">
              <span class="die spin">{DIE_FACES[5]}</span>
              <span>
                <b>{banner.yours ? '¡Usaste tu re-roll!' : `¡${banner.name} usó su re-roll!`}</b>
                <small>{banner.yours ? 'Era el único de esta preparación.' : 'Cambió un Pokémon por otro de los dados.'}</small>
              </span>
            </div>
          )}
        </For>
      </div>
      <PrepInfoDialog prep={prep} frame={frame} />
    </>
  );
}
