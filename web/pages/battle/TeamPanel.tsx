import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { GenderMark } from '../../components/GenderMark.tsx';
import { PlayerPill } from '../../components/room/PlayerPill.tsx';
import { Sprite } from '../../components/Sprite.tsx';
import { toast } from '../../state/toast.ts';
import type { BattleFighter, BattleSide, Position } from './battle.ts';
import type { Combat } from './combat.ts';

interface TeamView {
  sig: string;
  side: BattleSide;
  index: number;
  showHp: boolean;
  isYou: boolean;
  watching: boolean;
  switchable: ReadonlySet<number>;
}

function TeamChoice(props: { combat: Combat; fighter: BattleFighter; index: number; close: () => void; onInfo: () => void }) {
  let menu!: HTMLDivElement;
  const blocked = () => props.combat.switchBlockReason(props.index);
  createEffect(
    () => undefined,
    () => {
      menu.querySelector('button')?.focus();
      const outside = (event: PointerEvent) => {
        if (!(event.target as Element).closest?.('.team-choice')) props.close();
      };
      const armed = setTimeout(() => document.addEventListener('pointerdown', outside, true));
      return () => {
        clearTimeout(armed);
        document.removeEventListener('pointerdown', outside, true);
      };
    },
  );
  return (
    <div ref={menu} class="team-choice" role="menu" aria-label={`Opciones de ${props.fighter.name}`}>
      <Show
        when={blocked()}
        fallback={
          <button
            type="button"
            class="btn primary sm"
            role="menuitem"
            onClick={() => {
              props.close();
              props.combat.switchTo(props.index);
            }}
          >
            ⇄ Cambiar
          </button>
        }
      >
        {(reason) => (
          <button type="button" class="btn sm is-disabled" role="menuitem" aria-disabled="true" data-tip={reason()} onClick={() => toast(reason())}>
            ⇄ Cambiar
          </button>
        )}
      </Show>
      <button
        type="button"
        class="btn sm"
        role="menuitem"
        onClick={() => {
          props.close();
          props.onInfo();
        }}
      >
        Ver info
      </button>
    </div>
  );
}

function TeamMon(props: { combat: Combat; team: TeamView; fighter: BattleFighter | null; index: number; open: boolean; onToggle: (open: boolean) => void; onInfo: (side: number, index: number) => void }) {
  return (
    <Show
      when={props.fighter && !props.fighter.hidden ? props.fighter : null}
      fallback={
        <div class="team-mon unknown" aria-label="Pokémon sin revelar">
          <span class="team-q" aria-hidden="true">
            ?
          </span>
          <div class="team-info">
            <b>???</b>
            <small class="muted">Sin ver</small>
          </div>
        </div>
      }
    >
      {(fighter) => {
        const percent = () => Math.max(0, Math.min(100, (fighter().hp / fighter().stats.hp) * 100));
        const fainted = () => fighter().hp <= 0;
        const canSwitch = () => props.team.switchable.has(props.index);
        return (
          <div class={`team-mon${fainted() ? ' fainted' : ''}${props.index === props.team.side.active && !fainted() ? ' active' : ''}${canSwitch() ? ' can-switch' : ''}`}>
            <button
              type="button"
              class="team-main"
              aria-label={props.team.isYou ? `Opciones de ${fighter().name}` : `Ver info de ${fighter().name}`}
              aria-haspopup={props.team.isYou ? 'menu' : undefined}
              onClick={() => (props.team.isYou ? props.onToggle(true) : props.onInfo(props.team.index, props.index))}
            >
              <div class="team-sprite">
                <Sprite mon={fighter()} />
              </div>
              <div class="team-info">
                <b>
                  {fighter().name}
                  <GenderMark gender={fighter().gender} />
                </b>
                <small class="muted">{fainted() ? 'Debilitado' : `Nv ${fighter().level}`}</small>
                <Show when={props.team.showHp}>
                  <div class="team-hp" aria-label={`${Math.round(percent())}% de PV`}>
                    <i class={percent() < 20 ? 'low' : percent() < 50 ? 'mid' : undefined} style={{ width: `${percent()}%` }} />
                  </div>
                </Show>
                <Show when={canSwitch()}>
                  <span class="switch-chip">⇄ Puede entrar</span>
                </Show>
              </div>
            </button>
            <Show when={props.open}>
              <TeamChoice combat={props.combat} fighter={fighter()} index={props.index} close={() => props.onToggle(false)} onInfo={() => props.onInfo(props.team.index, props.index)} />
            </Show>
          </div>
        );
      }}
    </Show>
  );
}

const fighterSig = (fighter: BattleFighter | null) => (!fighter || fighter.hidden ? 0 : [fighter.uid, fighter.sprite, fighter.shiny, fighter.hp, fighter.stats?.hp, fighter.level, fighter.name]);

export function TeamPanel(props: { position: Position; combat: Combat; onInfo: (side: number, index: number) => void }) {
  const [choice, setChoice] = createSignal<number | null>(null);
  const team = createMemo<TeamView | null>(
    () => {
      const view = props.combat.snapshot();
      if (!view) return null;
      const index = props.combat.sideAt(props.position);
      const side = view.sides[index];
      const frame = props.combat.frame();
      const watching = frame?.you == null;
      const isYou = frame?.you === index;
      const showHp = watching || isYou;
      const switchable = isYou ? props.combat.switchOptions().map((action) => action.to!) : [];
      const sig = JSON.stringify([side.name, side.active, showHp, switchable, side.team.map(fighterSig)]);
      return { sig, side, index, showHp, isYou, watching, switchable: new Set(switchable) };
    },
    { equals: (a, b) => a?.sig === b?.sig },
  );
  const mustPick = () => (team()?.switchable.size ?? 0) > 0 && props.combat.frame()?.state?.phase !== 'choose';
  const foeReady = () => {
    const frame = props.combat.frame();
    const state = frame?.state;
    return props.position === 'foe' && frame?.you != null && !props.combat.playing() && state?.status === 'active' && state.phase === 'choose' && Boolean(state.sides[1 - frame.you]?.ready);
  };
  createEffect(team, () => {
    setChoice(null);
  });
  return (
    <aside class={`team-panel ${props.position}${mustPick() ? ' must-pick' : ''}${foeReady() ? ' foe-ready' : ''}`} aria-label={props.position === 'me' ? 'Equipo de la izquierda' : 'Equipo de la derecha'}>
      <Show when={team()} keyed>
        {(shown) => {
          const alive = shown.side.team.filter((fighter) => fighter && !fighter.hidden && fighter.hp > 0).length + shown.side.team.filter((fighter) => !fighter || fighter.hidden).length;
          return (
            <>
              <header class="team-panel-head">
                <span class="team-role">{shown.isYou ? 'Tú' : shown.watching ? `Jugador ${shown.index + 1}` : 'Rival'}</span>
                <span class="team-owner-wrap">
                  <PlayerPill side={shown.side} by={props.position} />
                </span>
                <span class="team-alive" aria-label={`${alive} de ${shown.side.team.length} en pie`}>
                  <For each={shown.side.team}>{(fighter, i) => <i class={fighter && !fighter.hidden && fighter.hp <= 0 ? 'out' : i() === shown.side.active ? 'on' : undefined} />}</For>
                </span>
              </header>
              <For each={shown.side.team}>
                {(fighter, i) => <TeamMon combat={props.combat} team={shown} fighter={fighter} index={i()} open={choice() === i()} onToggle={(open) => setChoice(open ? i() : null)} onInfo={props.onInfo} />}
              </For>
            </>
          );
        }}
      </Show>
    </aside>
  );
}
