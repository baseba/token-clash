import { createEffect, createMemo, For, Show } from 'solid-js';
import { BoostChips } from './BoostChips.tsx';
import { GenderMark } from '../../../../mon/GenderMark.tsx';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { TypeChips } from '../../../../mon/TypeChips.tsx';
import { conditionsOf, STATUS_INFO } from './engine/conditions.ts';
import { STAT } from '../../../../details/format.ts';
import type { BoostKey, MajorStatus } from '../../../../api/mon.ts';
import type { BattleFighter, BattleSide } from '../battle.ts';
import { spotKey, type Spot } from './engine/board.ts';
import { ownerName } from './duo.ts';
import type { Combat, HpTween } from './engine/combat.ts';
import { HIDDEN_HUD_VOLATILES, SCREEN, SCREEN_GUARDS, SIDE_COND, type ScreenKind } from './engine/narration.ts';

interface Chip {
  className: string;
  icon: string;
  text: string;
  tip: string;
  note?: string | null;
}

export function sideChips(side: BattleSide): Chip[] {
  const entries: [string, string | number | boolean][] = [];
  const hazards = side.hazards || {};
  if (hazards.spikes) entries.push(['spikes', `×${hazards.spikes}`]);
  if (hazards.stealthrock) entries.push(['stealthrock', '']);
  if (hazards.stickyweb) entries.push(['stickyweb', '']);
  for (const [key, turns] of Object.entries(side.conds || {})) entries.push([key, turns]);
  if (side.wish) entries.push(['wish', '']);
  const chips: Chip[] = entries
    .filter(([key]) => SIDE_COND[key])
    .map(([key, extra]) => ({ className: 'side-chip', icon: SIDE_COND[key].icon, text: ` ${SIDE_COND[key].name}${extra ? ` ${extra}` : ''}`, tip: SIDE_COND[key].name, note: SIDE_COND[key].desc ?? null }));
  if (side.toxicSpikes) chips.push({ className: 'side-chip', icon: 'poison', text: ` Púas Tóxicas ×${side.toxicSpikes}`, tip: 'Púas Tóxicas', note: 'Envenenan al que entra y toca el suelo.' });
  if (side.future) chips.push({ className: 'side-chip', icon: 'orb', text: ` ${side.future}`, tip: `${side.future} viene en camino` });
  return chips;
}

function hudChips(side: BattleSide, fighter: BattleFighter): Chip[] {
  const alive = fighter.hp > 0;
  const volatiles = alive ? conditionsOf({ status: null, volatiles: fighter.volatiles }).filter((condition) => !HIDDEN_HUD_VOLATILES.has(condition.key)) : [];
  return [
    ...volatiles.map((condition) => ({ className: 'vol-chip', icon: condition.icon, text: ` ${condition.name}`, tip: condition.name, note: condition.desc })),
    ...Object.entries(side.screens || {}).map(([kind, turns]) => ({
      className: `screen-chip ${kind}`,
      icon: 'shield',
      text: ` ${SCREEN[kind as ScreenKind]} ${turns}`,
      tip: `Reduce a la mitad el daño de ${SCREEN_GUARDS[kind as ScreenKind]} contra este equipo. Quedan ${turns} turnos.`,
    })),
    ...sideChips(side),
  ];
}

function countTo(element: HTMLElement, tween: HpTween): (() => void) | undefined {
  const label = (amount: number) => (tween.percent ? `${amount}%` : `${amount} / ${tween.max} PV`);
  if (document.hidden || tween.from === tween.to) {
    element.textContent = label(tween.to);
    return undefined;
  }
  const ms = Math.max(1, tween.ms);
  const startedAt = performance.now();
  let frame = 0;
  const step = (time: number) => {
    const progress = Math.min(1, (time - startedAt) / ms);
    element.textContent = label(Math.round(tween.from + (tween.to - tween.from) * Math.sin((progress * Math.PI) / 2)));
    if (progress < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

const barClass = (percent: number): string | undefined => (percent < 20 ? 'low' : percent < 50 ? 'mid' : undefined);

export function BattleHud(props: { spot: Spot; combat: Combat; onInfo: () => void }) {
  let number!: HTMLDivElement;
  const side = () => {
    const view = props.combat.snapshot();
    return view ? view.sides[props.combat.sideAt(props.spot.half)] : null;
  };
  const fighterIndex = () => side()?.slots[props.spot.slot]?.fighter ?? null;
  const fighter = () => {
    const shown = side();
    const index = fighterIndex();
    return shown && index !== null ? shown.team[index] : null;
  };
  const tween = createMemo(() => props.combat.hp()[spotKey(props.spot)]);
  const percent = () => {
    const shown = fighter();
    return shown ? Math.max(0, (shown.hp / shown.stats.hp) * 100) : null;
  };
  const chips = () => {
    const shown = side();
    const active = fighter();
    return shown && active ? hudChips(shown, active) : [];
  };
  const owner = () => {
    const frame = props.combat.frame();
    const index = fighterIndex();
    return frame?.duo && index !== null ? ownerName(frame, props.combat.sideAt(props.spot.half), index) : null;
  };
  const level = () => {
    const shown = fighter();
    return shown ? `Nv ${shown.level}` : '';
  };
  const bar = () => {
    const shown = percent();
    return shown === null ? null : { className: barClass(shown), style: { width: `${shown}%`, 'transition-duration': `${tween()?.ms ?? 0}ms` } };
  };
  const boosted = () => {
    const shown = fighter();
    return shown && shown.hp > 0 && (Object.keys(STAT) as BoostKey[]).some((key) => shown.boosts?.[key]) ? shown : null;
  };
  const acting = () => {
    const current = props.combat.acting();
    return current !== null && spotKey(current) === spotKey(props.spot);
  };
  createEffect(tween, (shown) => (shown ? countTo(number, shown) : undefined));
  return (
    <div class={`hud ${props.spot.half}${props.spot.slot ? ' second' : ''}${acting() ? ' acting' : ''}`}>
      <div class="nm">
        <span>
          <Show when={fighter()}>
            {(shown) => (
              <>
                <Show when={shown().shiny}>
                  <Glyph name="sparkle" label="Shiny" />{' '}
                </Show>
                {shown().name}
                <GenderMark gender={shown().gender} />
              </>
            )}
          </Show>
        </span>
        <span class="nm-end">
          <span>{level()}</span>
          <button class="info-btn" type="button" data-tip="Ver info" aria-label="Ver info del Pokémon" onClick={() => props.onInfo()}>
            i
          </button>
        </span>
      </div>
      <div class="sub">
        <Show when={side()}>
          {(shown) => {
            const active = () => shown().team[fighterIndex() ?? shown().active];
            const standing = () => shown().team.filter((member) => member.hp > 0).length;
            return (
              <>
                <TypeChips types={active().types} />
                <Show when={active().hp > 0 && active().status ? STATUS_INFO[active().status as MajorStatus] : undefined}>
                  {(info) => (
                    <span class={`cond ${active().status}`} tabindex="0" data-tip={info().name} data-tip-note={info().desc}>
                      <Glyph name={info().icon} />
                      {` ${info().short ?? info().name}`}
                    </span>
                  )}
                </Show>
                <span class="dots" aria-label={`Equipo: ${standing()} de ${shown().team.length} en pie`} data-tip={`${standing()} de ${shown().team.length} en pie`}>
                  <For each={shown().team}>{(member) => <i class={member.hp <= 0 ? 'out' : undefined} />}</For>
                </span>
              </>
            );
          }}
        </Show>
      </div>
      <div class="hp">
        <i class={bar()?.className} style={bar()?.style} />
      </div>
      <div class="hp-foot">
        <Show when={owner()}>{(name) => <span class="hud-owner">{`de ${name()}`}</span>}</Show>
        <div ref={number} class="hpnum" />
      </div>
      <div class="conds" hidden={Boolean(side()) && !chips().length && !boosted()}>
        <Show when={boosted()}>{(shown) => <BoostChips boosts={shown().boosts} />}</Show>
        <For each={chips()}>
          {(chip) => (
            <span class={chip.className} tabindex="0" data-tip={chip.tip} data-tip-note={chip.note ?? undefined}>
              <Glyph name={chip.icon} />
              {chip.text}
            </span>
          )}
        </For>
      </div>
    </div>
  );
}
