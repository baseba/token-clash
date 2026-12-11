import { createMemo, createSignal, For, onSettled, Show } from 'solid-js';
import { GenderMark } from '../../../../mon/GenderMark.tsx';
import { PlayerPill } from '../../PlayerPill.tsx';
import { Sprite } from '../../../../mon/Sprite.tsx';
import { toast } from '../../../../state/toast.ts';
import type { BattleFighter, Half } from '../battle.ts';
import { fieldedOf, type BoardSide } from './engine/board.ts';
import type { Combat } from './engine/combat.ts';
import { duoColumns, partnerFighter, partnerOf, type DuoColumns } from './duo.ts';

interface TeamView {
  sig: string;
  side: BoardSide;
  fielded: ReadonlySet<number>;
  index: number;
  showHp: boolean;
  isYou: boolean;
  watching: boolean;
  switchable: ReadonlySet<number>;
  partner: string | null;
  partnerFighters: ReadonlySet<number>;
  columns: DuoColumns | null;
}

function TeamChoice(props: { combat: Combat; fighter: BattleFighter; index: number; close: () => void; onInfo: () => void }) {
  let menu!: HTMLDivElement;
  const blocked = () => props.combat.switchBlockReason(props.index);
  onSettled(() => {
    menu.querySelector('button')?.focus();
    const outside = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.('.team-choice')) props.close();
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  });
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
        const ownedByPartner = () => props.team.partnerFighters.has(props.index);
        const commands = () => props.team.isYou && !ownedByPartner();
        return (
          <div class={`team-mon${fainted() ? ' fainted' : ''}${props.team.fielded.has(props.index) && !fainted() ? ' active' : ''}${canSwitch() ? ' can-switch' : ''}${ownedByPartner() ? ' partner' : ''}${props.team.columns?.places[props.index]?.['grid-column'] === '2' ? ' second-col' : ''}`} style={props.team.columns?.places[props.index]}>
            <button
              type="button"
              class="team-main"
              aria-label={commands() ? `Opciones de ${fighter().name}` : `Ver info de ${fighter().name}`}
              aria-haspopup={commands() ? 'menu' : undefined}
              onClick={() => (commands() ? props.onToggle(true) : props.onInfo(props.team.index, props.index))}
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

export function TeamPanel(props: { half: Half; combat: Combat; onInfo: (side: number, index: number) => void }) {
  const team = createMemo<TeamView | null>(
    () => {
      const view = props.combat.snapshot();
      if (!view) return null;
      const index = props.combat.sideAt(props.half);
      const side = view.sides[index];
      const frame = props.combat.frame();
      const watching = frame?.you == null;
      const isYou = frame?.you === index;
      const showHp = watching || isYou;
      const switchable = isYou ? props.combat.switchOptions().map((action) => action.to) : [];
      const fielded = fieldedOf(side);
      const partner = frame ? partnerOf(frame) : null;
      const partnerFighters = side.team.flatMap((_, i) => (frame && partnerFighter(frame, index, i) ? [i] : []));
      const columns = frame ? duoColumns(frame, index) : null;
      const sig = JSON.stringify([side.name, [...fielded], showHp, switchable, side.team.map(fighterSig), partner?.name, partnerFighters, columns]);
      return { sig, side, fielded, index, showHp, isYou, watching, switchable: new Set(switchable), partner: partner?.name ?? null, partnerFighters: new Set(partnerFighters), columns };
    },
    { equals: (a, b) => a?.sig === b?.sig },
  );
  const mustPick = () => (team()?.switchable.size ?? 0) > 0 && props.combat.frame()?.state?.phase !== 'choose';
  const foeReady = () => {
    const frame = props.combat.frame();
    const state = frame?.state;
    return props.half === 'foe' && frame?.you != null && !props.combat.playing() && state?.status === 'active' && state.phase === 'choose' && Boolean(state.sides[1 - frame.you]?.ready);
  };
  const [choice, setChoice] = createSignal<number | null>(() => {
    team();
    return null;
  });
  return (
    <aside class={`team-panel ${props.half}${team()?.columns ? ' duo' : ''}${mustPick() ? ' must-pick' : ''}${foeReady() ? ' foe-ready' : ''}`} aria-label={props.half === 'me' ? 'Equipo de la izquierda' : 'Equipo de la derecha'}>
      <Show when={team()} keyed>
        {(shown) => {
          const alive = shown.side.team.filter((fighter) => fighter && !fighter.hidden && fighter.hp > 0).length + shown.side.team.filter((fighter) => !fighter || fighter.hidden).length;
          return (
            <>
              <header class="team-panel-head">
                <span class="team-role">{shown.isYou ? (shown.partner ? `Tú y ${shown.partner}` : 'Tú') : shown.watching ? `Jugador ${shown.index + 1}` : 'Rival'}</span>
                <Show
                  when={shown.columns}
                  fallback={
                    <span class="team-owner-wrap">
                      <PlayerPill side={shown.side} by={props.half} />
                    </span>
                  }
                >
                  {(columns) => (
                    <span class="duo-cols">
                      <For each={columns().names}>{(name) => <b>{name}</b>}</For>
                    </span>
                  )}
                </Show>
                <span class="team-alive" aria-label={`${alive} de ${shown.side.team.length} en pie`}>
                  <For each={shown.side.team}>{(fighter, i) => <i class={fighter && !fighter.hidden && fighter.hp <= 0 ? 'out' : shown.fielded.has(i()) ? 'on' : undefined} />}</For>
                </span>
              </header>
              <For each={shown.columns?.order ?? shown.side.team.map((_, i) => i)}>
                {(at) => <TeamMon combat={props.combat} team={shown} fighter={shown.side.team[at] ?? null} index={at} open={choice() === at} onToggle={(open) => setChoice(open ? at : null)} onInfo={props.onInfo} />}
              </For>
            </>
          );
        }}
      </Show>
    </aside>
  );
}
