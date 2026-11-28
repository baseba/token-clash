import { For, Match, Show, Switch } from 'solid-js';
import { TrainerImg } from '../../components/AvatarPic.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import type { Goal } from '../../lib/achievements.ts';
import { trainerLabel } from '../../lib/trainers.ts';
import { useProfileShop } from './profile.ts';
import { ShopAction } from './ShopCards.tsx';
import { baseOf, familyLabel, familyMembers, goalProgress, rarityLabel, recolorCount, STATE_GLYPH, unlockTip, VERSION_STATUS, versionName, versionState, type ShopItem, type VersionState } from './shop.ts';

function GoalList(props: { goals: Goal[] }) {
  return (
    <ul class="unlock-goals">
      <For each={props.goals}>
        {(goal) => (
          <li class={goal.have >= goal.need ? 'is-done' : undefined}>
            <span>
              {goal.text}
              <Show when={goal.hint}>
                {(hint) => (
                  <span class="goal-hint" tabindex="0" data-tip={hint()} aria-label={hint()}>
                    ?
                  </span>
                )}
              </Show>
            </span>
            <span class="unlock-bar" role="progressbar" aria-valuemin="0" aria-valuemax={goal.need} aria-valuenow={goal.have}>
              <i style={{ width: `${(goal.have / goal.need) * 100}%` }} />
            </span>
            <small class="muted">{goalProgress(goal)}</small>
          </li>
        )}
      </For>
    </ul>
  );
}

function FamilyGoals(props: { focus: string; ways: Goal[][]; unlocked: boolean }) {
  return (
    <div class={`family-goals${props.unlocked ? ' is-done' : ''}`}>
      <b>
        <Glyph name={props.unlocked ? 'check' : 'lock'} />
        {props.unlocked ? ` Cómo conseguiste a ${trainerLabel(props.focus)}` : ` Cómo conseguir a ${trainerLabel(props.focus)}`}
      </b>
      <Show when={props.ways.length > 1} fallback={<GoalList goals={props.ways[0]} />}>
        <div class="unlock-ways">
          <For each={props.ways}>
            {(goals, i) => (
              <>
                <Show when={i() > 0}>
                  <p class="unlock-or">o bien</p>
                </Show>
                <div class="unlock-way">
                  <small class="muted">{`Opción ${i() + 1}`}</small>
                  <GoalList goals={goals} />
                </div>
              </>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

function VersionAction(props: { item: ShopItem; state: VersionState; focus: string }) {
  const profile = useProfileShop();
  const key = () => props.item.key ?? '';
  return (
    <Switch fallback={<ShopAction item={props.item} />}>
      <Match when={props.state === 'equipped'}>
        <span class="chip ready-chip">En uso</span>
      </Match>
      <Match when={props.state === 'owned'}>
        <button
          class="btn sm primary"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            profile.equip(props.item);
          }}
        >
          Equipar
        </button>
      </Match>
      <Match when={props.state === 'locked' && key() === props.focus}>
        <small class="muted">Metas arriba ↑</small>
      </Match>
      <Match when={props.state === 'locked'}>
        <button
          class="btn sm ghost"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            profile.openFamily(baseOf(key()), key());
          }}
        >
          Ver metas
        </button>
      </Match>
    </Switch>
  );
}

function FamilyCard(props: { base: string; focus: string; item: ShopItem }) {
  const profile = useProfileShop();
  const key = () => props.item.key ?? '';
  const state = () => versionState(profile.context(), props.item);
  const tip = () => unlockTip(profile.context(), key());
  const pickable = () => key() !== props.focus && Boolean(profile.context().progress.get(key())?.goals?.length);
  return (
    <div class={`family-card state-${state()}${key() === props.focus ? ' is-focus' : ''}${pickable() ? ' is-pickable' : ''}`} onClick={() => pickable() && profile.openFamily(props.base, key())}>
      <div class="tile-stage" data-tip={tip().tip} data-tip-note={tip().note ?? undefined}>
        <TrainerImg trainer={key()} />
      </div>
      <b>{versionName(key())}</b>
      <small class={`family-status state-${state()}`}>
        <Glyph name={STATE_GLYPH[state()]} />
        {` ${VERSION_STATUS[state()]}`}
      </small>
      <VersionAction item={props.item} state={state()} focus={props.focus} />
    </div>
  );
}

export function TrainerFamilyDialog(props: { base: string; focus: string }) {
  const profile = useProfileShop();
  const members = () => familyMembers(profile.context(), props.base);
  const focused = () => profile.context().progress.get(props.focus);
  const ways = () => {
    const progress = focused();
    if (progress?.ways?.length) return progress.ways;
    return progress?.goals?.length ? [progress.goals] : null;
  };
  const summary = () => {
    const progress = profile.context().progress.get(props.base);
    return [progress?.rarity ? rarityLabel(progress.rarity) : null, progress?.title, recolorCount(props.base, members().length)].filter(Boolean).join(' · ');
  };
  return (
    <div class="confirm-body family">
      <button class="info-close" type="button" aria-label="Cerrar" onClick={() => profile.close()}>
        ×
      </button>
      <header class="family-head">
        <h2>{familyLabel(props.base)}</h2>
        <p class="muted small">{summary()}</p>
      </header>
      <Show when={ways()}>{(shown) => <FamilyGoals focus={props.focus} ways={shown()} unlocked={Boolean(focused()?.unlocked)} />}</Show>
      <div class="family-grid">
        <For each={members()}>{(item) => <FamilyCard base={props.base} focus={props.focus} item={item} />}</For>
      </div>
    </div>
  );
}
