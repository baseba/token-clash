import { createMemo, Show, untrack } from 'solid-js';
import { AbilityChip } from '../../components/AbilityChip.tsx';
import { GenderMark } from '../../components/GenderMark.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Sprite } from '../../components/Sprite.tsx';
import { TypeChips } from '../../components/TypeChips.tsx';
import { DIE_FACES, type PrepFighter, type PrepSide, type PreviewFrame } from './battle.ts';
import { CARD_STAGGER_MS, cardKey, DIE_STAGGER_MS } from './prep.ts';
import type { Prep } from './prep-state.ts';
import { MatchupBadges } from './PrepInfoCard.tsx';

interface Slot {
  key: string;
  kind: 'card' | 'die' | 'reroll';
  card: string;
  fighter: PrepFighter;
  className: string;
  delay: string;
}

function slotMemo(prep: Prep, frame: () => PreviewFrame, side: number, index: number, own: boolean) {
  return createMemo<Slot | undefined>(
    (previous) => {
      const shown = frame();
      const fighter = shown.preview.sides[side]?.party[index];
      if (!fighter) return undefined;
      const rolling = prep.rollingOn(side);
      const kind = prep.rerolling().get(side) === index ? 'reroll' : rolling && index >= prep.revealed() ? 'die' : 'card';
      const card = kind === 'card' ? cardKey(fighter) : kind;
      const rivals = (shown.preview.sides[1 - side]?.party ?? []).map(cardKey).join('/');
      const key = kind === 'card' ? `${card}#${rivals}` : kind;
      if (previous?.key === key) return previous;
      const fromReroll = previous?.kind === 'reroll';
      const swapped = (previous?.kind === 'card' && previous.card !== card) || fromReroll;
      const entered = prep.isEntered();
      const animation = `${entered || rolling ? '' : ' enter'}${rolling && index === prep.justRevealed() ? ' reveal' : ''}`;
      const extra = `${swapped && !animation.includes(' reveal') ? ' reveal' : ''}${fromReroll ? ' rerolled-in' : ''}`;
      return { key, kind, card, fighter, className: kind === 'card' ? `${animation}${extra}` : extra, delay: own && entered ? '0ms' : `${index * CARD_STAGGER_MS}ms` };
    },
    { equals: (a, b) => a?.key === b?.key },
  );
}

function DieCard(props: { index: number; extra: string }) {
  return (
    <div class={`prep-card dice-slot${props.extra}`} aria-label="Lanzando dados">
      <div class="die spin" style={{ 'animation-delay': `${-props.index * DIE_STAGGER_MS}ms` }}>
        {DIE_FACES[props.index % DIE_FACES.length]}
      </div>
      <b>???</b>
    </div>
  );
}

function RerollDie(props: { index: number; extra: string }) {
  return (
    <div class={`prep-card dice-slot reroll-die${props.extra}`} aria-label="Re-roll: lanzando los dados">
      <div class="die spin">{DIE_FACES[props.index % DIE_FACES.length]}</div>
      <b>Re-roll…</b>
    </div>
  );
}

function RerollTag(props: { side: PrepSide; index: number; rerolling: boolean }) {
  return (
    <Show when={props.side.rerolled === props.index && !props.rerolling}>
      <span class="reroll-tag" title="Este Pokémon salió del re-roll">
        <Glyph name="dice" /> Re-roll
      </span>
    </Show>
  );
}

export interface CardLook {
  chosen: boolean;
  drafting?: boolean;
  benched: boolean;
  order: number;
  disabled?: boolean;
}

function PrepCard(props: { slot: Slot; side: PrepSide; foeParty: PrepFighter[]; index: number; own: boolean; random: boolean; rerolling: boolean; look: CardLook; onOpen: () => void }) {
  const fighter = () => props.slot.fighter;
  const full = () => props.own || Boolean(fighter().moves);
  const onKey = (event: KeyboardEvent) => {
    if (props.own) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      props.onOpen();
    } else if (event.key === 'Enter') props.onOpen();
  };
  const className = () =>
    `prep-card ${props.own ? 'own' : `seen${full() ? ' full' : ''}`}${props.slot.className}${props.look.chosen ? ' chosen' : ''}${props.look.drafting ? ' drafting' : ''}${props.look.benched ? ' benched' : ''}`;
  return (
    <div
      class={className()}
      style={{ 'animation-delay': props.slot.delay }}
      role="button"
      tabindex="0"
      aria-label={props.own ? `${fighter().name}: ver info y elegir` : `Ver info de ${fighter().name}`}
      aria-disabled={props.own ? (props.look.disabled ? 'true' : 'false') : undefined}
      onClick={() => props.onOpen()}
      onKeyDown={onKey}
    >
      <span class="badge" hidden={props.look.order < 0}>
        {props.look.order >= 0 ? String(props.look.order + 1) : ''}
      </span>
      <RerollTag side={props.side} index={props.index} rerolling={props.rerolling} />
      <div>
        <Sprite mon={fighter()} />
      </div>
      <b>
        {fighter().name}
        <GenderMark gender={fighter().gender} />
      </b>
      <Show when={full()}>
        <small class="muted">{`Nv ${fighter().level}`}</small>
      </Show>
      <TypeChips types={fighter().types ?? []} />
      <Show when={(props.own ? props.random : full()) && fighter().abilityInfo}>
        <AbilityChip info={fighter().abilityInfo} />
      </Show>
      <Show when={full()}>
        <small class="prep-moves muted">{(fighter().moves ?? []).map((move) => move.name).join(' · ')}</small>
      </Show>
      <MatchupBadges fighter={fighter()} foes={props.foeParty} />
    </div>
  );
}

export function PrepSlot(props: { prep: Prep; frame: () => PreviewFrame; side: number; index: number; own: boolean; look: () => CardLook }) {
  const slot = slotMemo(props.prep, props.frame, untrack(() => props.side), props.index, props.own);
  const sideOf = () => props.frame().preview.sides[props.side];
  const open = () => {
    const shown = slot();
    if (!shown) return;
    props.prep.openInfo({ fighter: shown.fighter, side: props.side, index: props.own ? props.index : null, slot: props.index });
  };
  return (
    <Show when={slot()} keyed>
      {(shown) =>
        shown.kind === 'die' ? (
          <DieCard index={props.index} extra={shown.className} />
        ) : shown.kind === 'reroll' ? (
          <RerollDie index={props.index} extra={shown.className} />
        ) : (
          <PrepCard
            slot={shown}
            side={sideOf()}
            foeParty={props.frame().preview.sides[1 - props.side]?.party ?? []}
            index={props.index}
            own={props.own}
            random={props.frame().preview.mode === 'random'}
            rerolling={props.prep.rerolling().get(props.side) === props.index}
            look={props.look()}
            onOpen={open}
          />
        )
      }
    </Show>
  );
}

