import { createEffect, createSignal, For, onSettled, Show, untrack } from 'solid-js';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { PlayerPill } from '../../PlayerPill.tsx';
import { trainerShort } from '../../names.ts';
import { me } from '../../../../auth/session.ts';
import { createArena } from './engine/arena.ts';
import { battleScene, HALVES, type Challenge } from '../battle.ts';
import { SPOT_KEYS, spotKey, type Spot } from './engine/board.ts';
import { BattleControls } from './BattleControls.tsx';
import { BattleHud } from './BattleHud.tsx';
import type { Combat } from './engine/combat.ts';
import { ForfeitDialog, InfoDialog, type InfoTarget } from './CombatDialogs.tsx';
import { FieldDialog, FieldPill } from './FieldPill.tsx';
import { ResultOverlay, VsSplash } from './ResultOverlay.tsx';
import type { CombatStatus, RoomBarState } from '../RoomBar.tsx';
import { TeamPanel } from './TeamPanel.tsx';
import { ownerName, pairName, partnerOf, sideTitle, sideTitles, youSurrendered } from './duo.ts';

type Dialog = { kind: 'none' } | { kind: 'info'; target: InfoTarget } | { kind: 'field' } | { kind: 'forfeit' };

const NO_DIALOG: Dialog = { kind: 'none' };

function VsTags(props: { combat: Combat }) {
  return (
    <span class="vs-line">
      <Show when={props.combat.snapshot()}>
        {(view) => {
          const named = (side: number) => {
            const frame = props.combat.frame();
            const pair = frame ? pairName(frame, side) : null;
            return pair ? { ...view().sides[side], name: pair } : view().sides[side];
          };
          const tag = (side: number) => <PlayerPill side={named(side)} by={props.combat.half(side)} you={props.combat.frame()?.you === side} />;
          return (
            <>
              {tag(props.combat.mine())}
              <span class="muted"> vs </span>
              {tag(1 - props.combat.mine())}
            </>
          );
        }}
      </Show>
    </span>
  );
}

function BattleTimer(props: { combat: Combat }) {
  return (
    <span class={`timer${props.combat.timer()?.urgent ? ' urgent' : ''}`}>
      <Show when={props.combat.timer()}>
        {(timer) => (
          <>
            <Glyph name="clock" />
            {` ${timer().seconds}s`}
          </>
        )}
      </Show>
    </span>
  );
}

export function CombatView(props: { challenge: Challenge; combat: Combat; bar: RoomBarState }) {
  const challenge = untrack(() => props.challenge);
  const combat = untrack(() => props.combat);
  const bar = untrack(() => props.bar);
  const scene = battleScene(challenge);
  const windowSkin = untrack(() => me()?.shop?.equipped?.window);
  const [dialog, setDialog] = createSignal<Dialog>(NO_DIALOG);
  let arena!: HTMLDivElement;
  let field!: HTMLDivElement;
  let spotMe!: HTMLDivElement;
  let spotFoe!: HTMLDivElement;
  let spotMeSecond!: HTMLDivElement;
  let spotFoeSecond!: HTMLDivElement;
  let trainerMe!: HTMLDivElement;
  let trainerFoe!: HTMLDivElement;
  let trainerImageMe!: HTMLImageElement;
  let trainerImageFoe!: HTMLImageElement;
  let partnerImageMe!: HTMLImageElement;
  let partnerImageFoe!: HTMLImageElement;
  let say!: HTMLDivElement;
  let log!: HTMLDivElement;

  const openInfo = (side: number, index: number) => {
    const view = combat.snapshot();
    if (!view) return;
    const fighter = view.sides[side].team[index];
    if (!fighter || fighter.hidden) return;
    const frame = combat.frame();
    const owner = (frame && ownerName(frame, side, index)) ?? trainerShort(view.sides[side].name);
    setDialog({ kind: 'info', target: { fighter, own: frame?.you === side || view.status === 'finished', owner } });
  };
  const closeDialog = (kind: Dialog['kind']) => setDialog((current) => (current.kind === kind ? NO_DIALOG : current));
  const infoTarget = () => {
    const current = dialog();
    return current.kind === 'info' ? current.target : null;
  };
  const openAt = (spot: Spot) => {
    const view = combat.snapshot();
    const side = combat.sideAt(spot.half);
    const index = view?.sides[side]?.slots[spot.slot]?.fighter;
    if (index !== undefined) openInfo(side, index);
  };
  const tapSpot = (spot: Spot) => combat.aimAt(spot) || openAt(spot);
  const votingPartner = () => {
    const frame = combat.frame();
    const partner = frame ? partnerOf(frame) : null;
    return partner && !partner.autopilot && !partner.surrendered ? partner.name : null;
  };
  const forfeitHidden = () => !combat.canSurrender() || combat.frame()?.you == null || combat.frame()?.state.status !== 'active';
  const voteIn = () => {
    const frame = combat.frame();
    if (!frame?.duo) return null;
    return youSurrendered(frame) ? (partnerOf(frame)?.name ?? '') : null;
  };
  const splashPairs = (): [string, string] | null => {
    const frame = combat.frame();
    return frame?.duo ? sideTitles(frame) : null;
  };
  const rivalTitle = () => {
    const frame = combat.frame();
    if (frame?.duo) return sideTitle(frame, 1 - combat.mine());
    return trainerShort(combat.snapshot()?.sides[1 - combat.mine()]?.name ?? 'Tu rival');
  };
  const flagDisabled = () => (combat.frame()?.duo ? voteIn() !== null : combat.surrendered());

  const status: CombatStatus = {
    turn: <span class="room-bar-turn">{combat.turnText()}</span>,
    vs: <VsTags combat={combat} />,
    field: <FieldPill field={combat.snapshot()?.field} onOpen={() => setDialog({ kind: 'field' })} />,
    timer: <BattleTimer combat={combat} />,
    forfeit: (
      <button class="btn sm ghost danger forfeit-btn" type="button" hidden={forfeitHidden()} disabled={flagDisabled()} aria-label="Rendirse" data-tip={voteIn() === null ? 'Abandonar esta pelea' : `Ya pediste rendirte: falta ${voteIn()}`} onClick={() => setDialog({ kind: 'forfeit' })}>
        <Glyph name="flag" />
        <span class="forfeit-label"> Rendirse</span>
      </button>
    ),
  };

  createEffect(
    () => combat.aimSpots().map(spotKey),
    (keys) => {
      const spots = { me0: spotMe, me1: spotMeSecond, foe0: spotFoe, foe1: spotFoeSecond };
      for (const key of SPOT_KEYS) spots[key]?.classList.toggle('aim-option', keys.includes(key));
    },
  );

  onSettled(() => {
    const controller = createArena(
      { arena, field, spots: { me0: spotMe, me1: spotMeSecond, foe0: spotFoe, foe1: spotFoeSecond }, trainers: { me: trainerMe, foe: trainerFoe }, trainerImages: { me: trainerImageMe, foe: trainerImageFoe }, partnerImages: { me: partnerImageMe, foe: partnerImageFoe } },
      scene,
    );
    combat.attach(controller, { log, say });
    bar.setStatus(status);
    return () => {
      controller.destroy();
      bar.setStatus(null);
    };
  });

  const sky = () => {
    const shown = combat.snapshot()?.field;
    return `sky${shown?.weather ? ` ${shown.weather}` : ''}${shown?.weatherSuppressed ? ' suppressed' : ''}`;
  };
  const terrain = () => {
    const shown = combat.snapshot()?.field;
    return `terrain-glow${shown?.terrain ? ` ${shown.terrain}` : ''}`;
  };

  return (
    <>
      <div class="battle-screen">
        <div class="stage battle-stage">
          <TeamPanel half="me" combat={combat} onInfo={openInfo} />
          <div ref={arena} class="arena">
            <div ref={field} class="battle-field">
              <img class="arena-bg" src={scene.image} alt="" draggable="false" />
              <div class="battle-pad foe" aria-hidden="true" />
              <div class="battle-pad me" aria-hidden="true" />
              <div class={terrain()} aria-hidden="true" />
              <div ref={spotFoe} class="spot foe" onClick={() => tapSpot({ half: 'foe', slot: 0 })} />
              <div ref={spotFoeSecond} class="spot foe second" hidden onClick={() => tapSpot({ half: 'foe', slot: 1 })} />
              <div ref={spotMe} class="spot me" onClick={() => tapSpot({ half: 'me', slot: 0 })} />
              <div ref={spotMeSecond} class="spot me second" hidden onClick={() => tapSpot({ half: 'me', slot: 1 })} />
              <div ref={trainerFoe} class="field-trainer foe" aria-hidden="true">
                <img ref={trainerImageFoe} class="trainer-img" alt="" draggable="false" />
                <img ref={partnerImageFoe} class="trainer-img partner" alt="" draggable="false" hidden />
              </div>
              <div ref={trainerMe} class="field-trainer me" aria-hidden="true">
                <img ref={trainerImageMe} class="trainer-img" alt="" draggable="false" />
                <img ref={partnerImageMe} class="trainer-img partner" alt="" draggable="false" hidden />
              </div>
              <div class={sky()} aria-hidden="true" />
            </div>
            <Show
              when={combat.spots().length > 2}
              fallback={
                <For each={combat.spots()} keyed={(spot) => spotKey(spot)}>
                  {(spot) => <BattleHud spot={spot()} combat={combat} onInfo={() => openAt(spot())} />}
                </For>
              }
            >
              <For each={HALVES}>
                {(half) => (
                  <div class={`hud-stack ${half}`}>
                    <For each={combat.spots().filter((spot) => spot.half === half)} keyed={(spot) => spotKey(spot)}>
                      {(spot) => <BattleHud spot={spot()} combat={combat} onInfo={() => openAt(spot())} />}
                    </For>
                  </div>
                )}
              </For>
            </Show>
            <div ref={say} class={`say${windowSkin ? ` win-theme win-${windowSkin}` : ''}`} aria-live="polite" />
            <Show when={combat.splash()}>{(sides) => <VsSplash sides={sides()} pairs={splashPairs()} />}</Show>
            <Show when={combat.result()}>{(result) => <ResultOverlay result={result()} half={combat.half} isYou={(side) => combat.frame()?.you === side} onDismiss={combat.dismissResult} />}</Show>
          </div>
          <TeamPanel half="foe" combat={combat} onInfo={openInfo} />
        </div>
        <div class="battle-layout wide">
          <BattleControls challenge={challenge} combat={combat} class={`card battle-controls${windowSkin ? ` win-moves win-${windowSkin}` : ''}`} onInfo={() => openAt(combat.choice()?.at.slot === 1 ? { half: 'me', slot: 1 } : { half: 'me', slot: 0 })} />
          <div class="fixed-slot">
            <div ref={log} class="card log" />
          </div>
        </div>
      </div>
      <InfoDialog target={infoTarget()} onClose={() => closeDialog('info')} />
      <ForfeitDialog
        challenge={challenge}
        open={dialog().kind === 'forfeit' && !forfeitHidden()}
        rival={rivalTitle()}
        partner={votingPartner()}
        onClose={() => closeDialog('forfeit')}
        onGiveUp={combat.surrender}
      />
      <Show when={dialog().kind === 'field'}>
        <FieldDialog field={combat.snapshot()?.field} onClose={() => closeDialog('field')} />
      </Show>
    </>
  );
}
