import { createSignal, For, Match, Show, Switch } from 'solid-js';
import { AvatarPic, TrainerImg } from '../../trainer/AvatarPic.tsx';
import { Glyph } from '../../ui/Glyph.tsx';
import { tokensM } from '../../lib/format.ts';
import { served } from '../../served.ts';
import { useProfileShop } from './profile.ts';
import { ballVersions, baseOf, CORNER_TIP, editionName, familyLabel, genderPick, isEquipped, itemLabel, rarityLabel, rarityOf, shownBall, STATE_GLYPH, unlockTip, VERSION_STATUS, versionState, type ShopItem, type TrainerFamily } from './shop.ts';

export const ballIcon = (key: string, open = false): string => served(`/anims/ui/${key}${open ? '_open' : ''}.png`);

export function ShopPreview(props: { item: ShopItem }) {
  const profile = useProfileShop();
  const key = () => props.item.key;
  return (
    <Switch
      fallback={
        <span class="trainer-frame">
          <TrainerImg trainer={key() ?? ''} />
        </span>
      }
    >
      <Match when={props.item.kind === 'ball'}>
        <span class="shop-ball">
          <img src={ballIcon(key() ?? '')} alt="" draggable="false" />
          <img src={ballIcon(key() ?? '', true)} alt="" draggable="false" />
        </span>
      </Match>
      <Match when={props.item.kind === 'window'}>
        <span class={`say-sample${key() ? ` win-theme win-${key()}` : ''}`}>
          <b>¿Qué hará tu Pokémon?</b>
          <small>Tu Pikachu usó Impactrueno.</small>
        </span>
      </Match>
      <Match when={props.item.kind === 'frame'}>
        <AvatarPic avatar={profile.context().avatar} size="lg" frame={key()} />
      </Match>
    </Switch>
  );
}

export function ShopAction(props: { item: ShopItem }) {
  const profile = useProfileShop();
  const short = () => props.item.price - profile.context().shop.balance;
  const requires = () => (props.item.free ? '' : (props.item.requiresName ?? ''));
  return (
    <Switch
      fallback={
        <button class="btn sm" type="button" onClick={() => void profile.equip(props.item)}>
          Equipar
        </button>
      }
    >
      <Match when={props.item.free && props.item.locked}>
        <button class="btn sm ghost" type="button" onClick={() => profile.openFamily(baseOf(props.item.key ?? ''), props.item.key)}>
          <Glyph name="lock" /> ¿Cómo?
        </button>
      </Match>
      <Match when={!props.item.free && !props.item.owned && props.item.available === false}>
        <span class="muted small shop-locked" data-tip={`Desbloquea a ${requires()} para poder comprarla`}>
          <Glyph name="lock" />
          {` Primero ${requires()} · `}
          <Glyph name="coin" />
          {` ${tokensM(props.item.price)}`}
        </span>
      </Match>
      <Match when={!props.item.owned}>
        <button class="btn sm primary" type="button" disabled={short() > 0} data-tip={short() > 0 ? `Te faltan ${tokensM(short())}` : undefined} onClick={() => profile.open({ kind: 'buy', item: props.item })}>
          <Glyph name="coin" />
          {` ${tokensM(props.item.price)}`}
        </button>
      </Match>
      <Match when={isEquipped(profile.context(), props.item)}>
        <span class="chip ready-chip">
          <Glyph name="check" /> Equipado
        </span>
      </Match>
    </Switch>
  );
}

export function ShopCard(props: { item: ShopItem }) {
  const profile = useProfileShop();
  const versions = () => (props.item.kind === 'ball' ? ballVersions(profile.context(), props.item) : [props.item]);
  const [picked, setPicked] = createSignal<string | null>(null);
  const shown = () => versions().find((item) => item.key === picked()) ?? (props.item.kind === 'ball' ? shownBall(profile.context(), props.item) : props.item);
  const state = () => versionState(profile.context(), shown());
  const label = () => itemLabel(shown());
  const rarity = () => rarityOf(profile.context(), props.item);
  return (
    <div class={`shop-card state-${state()}${isEquipped(profile.context(), shown()) ? ' is-equipped' : ''}${props.item.rarity ? ` rarity-${props.item.rarity}` : ''}`}>
      <div class="shop-preview">
        <ShopPreview item={shown()} />
        <span class={`tile-corner state-${state()}`} data-tip={CORNER_TIP[state()]} aria-label={CORNER_TIP[state()]}>
          <Glyph name={STATE_GLYPH[state()]} />
        </span>
      </div>
      <div class="shop-info">
        <b data-tip={shown().desc}>{label()}</b>
        <span class={`rarity-tag rarity-${rarity()}`}>{rarityLabel(rarity())}</span>
        <Show when={versions().length > 1}>
          <div class="ball-swatches" role="group" aria-label="Colores que trae la Ball">
            <For each={versions()}>
              {(item) => (
                <button
                  type="button"
                  class={`ball-swatch${isEquipped(profile.context(), item) ? ' is-equipped' : ''}`}
                  data-tip={editionName(item)}
                  aria-label={editionName(item)}
                  aria-pressed={item.key === shown().key ? 'true' : 'false'}
                  onClick={() => setPicked(item.key)}
                >
                  <img src={ballIcon(item.key ?? 'pb')} alt="" draggable="false" />
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>
      <div class="shop-action">
        <Show when={props.item.kind === 'ball'}>
          <button class="btn sm ghost shop-try" type="button" data-tip="Ver en combate" aria-label={`Ver ${label()} en combate`} onClick={() => profile.open({ kind: 'ball', item: props.item, picked: shown().key ?? undefined })}>
            <Glyph name="play" />
            <span class="shop-try-label"> Probar</span>
          </button>
        </Show>
        <ShopAction item={shown()} />
      </div>
    </div>
  );
}

export function TrainerTile(props: { family: TrainerFamily; gender: string }) {
  const profile = useProfileShop();
  const members = () => props.family.members;
  const shown = () => members().find((item) => isEquipped(profile.context(), item)) ?? genderPick(props.family, props.gender) ?? members()[0];
  const state = () => versionState(profile.context(), shown());
  const owned = () => members().filter((item) => item.owned).length;
  const rarity = () => profile.context().progress.get(props.family.key)?.rarity;
  const sub = () => {
    const known = rarity();
    if (state() === 'equipped') return 'En uso';
    return known ? rarityLabel(known) : 'Común';
  };
  const tip = () => unlockTip(profile.context(), shown().key ?? '');
  return (
    <button
      type="button"
      class={`trainer-tile state-${state()}${rarity() ? ` rarity-${rarity()}` : ''}`}
      data-tip={tip().tip}
      data-tip-note={tip().note ?? undefined}
      aria-label={`${familyLabel(props.family.key)}: ${VERSION_STATUS[state()]}`}
      onClick={() => profile.openFamily(props.family.key)}
    >
      <span class={`tile-corner state-${state()}`} aria-hidden="true">
        <Glyph name={STATE_GLYPH[state()]} />
      </span>
      <span class="tile-stage">
        <TrainerImg trainer={shown().key ?? ''} />
      </span>
      <b class="tile-name">{familyLabel(props.family.key)}</b>
      <small class="tile-sub">{sub()}</small>
      <Show when={members().length > 1} fallback={<small class="tile-colors is-empty">{' '}</small>}>
        <small class={`tile-colors${owned() === members().length ? ' is-complete' : ''}`}>
          <Glyph name="palette" />
          {` ${owned()}/${members().length}`}
        </small>
      </Show>
    </button>
  );
}
