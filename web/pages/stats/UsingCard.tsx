import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { AvatarPic, TrainerImg } from '../../components/AvatarPic.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { trainerLabel } from '../../lib/trainers.ts';
import { served, shop } from '../../served.ts';
import type { ShopPick, TrainerProfile } from './stats.ts';

const RARITIES: Record<string, { label: string }> = shop.RARITIES;
const DEFAULT_BALL = 'pb';

function RarityTag(props: { item: ShopPick | null; free: boolean }) {
  return (
    <Show when={props.item?.rarity} fallback={props.free ? <span class="rarity-tag">{RARITIES.free.label}</span> : null}>
      {(rarity) => <span class={`rarity-tag rarity-${rarity()}`}>{RARITIES[rarity()]?.label ?? rarity()}</span>}
    </Show>
  );
}

function UsingSlot(props: { title: string; item: ShopPick | null; fallback: string; free?: boolean; children: JSX.Element }) {
  return (
    <div class="using-slot">
      <div class="using-preview">{props.children}</div>
      <small class="muted">{props.title}</small>
      <b>{props.item?.name ?? props.fallback}</b>
      <RarityTag item={props.item} free={props.free ?? true} />
    </div>
  );
}

export function UsingCard(props: { profile: TrainerProfile }) {
  const avatar = () => props.profile.avatar ?? '';
  const ball = () => props.profile.using.ball?.key ?? DEFAULT_BALL;
  const windowKey = () => props.profile.using.window?.key;
  return (
    <div class="card">
      <h2>
        <Glyph name="star" /> Lo que usa de la tienda
      </h2>
      <div class="using-grid">
        <UsingSlot title="Entrenador" item={props.profile.using.trainer} fallback={trainerLabel(avatar())} free={false}>
          <span class="trainer-frame">
            <TrainerImg trainer={avatar()} />
          </span>
        </UsingSlot>
        <UsingSlot title="Poké Ball" item={props.profile.using.ball} fallback="Poké Ball">
          <span class="shop-ball">
            <img src={served(`/anims/ui/${ball()}.png`)} alt="" draggable="false" />
            <img src={served(`/anims/ui/${ball()}_open.png`)} alt="" draggable="false" />
          </span>
        </UsingSlot>
        <UsingSlot title="Ventana" item={props.profile.using.window} fallback="Ventana normal">
          <span class={`say-sample${windowKey() ? ` win-theme win-${windowKey()}` : ''}`}>
            <b>¿Qué hará tu Pokémon?</b>
            <small>{`${props.profile.name} entra en combate.`}</small>
          </span>
        </UsingSlot>
        <UsingSlot title="Marco de perfil" item={props.profile.using.frame} fallback="Sin marco">
          <AvatarPic avatar={props.profile.avatar} size="lg" frame={props.profile.using.frame?.key ?? null} />
        </UsingSlot>
      </div>
    </div>
  );
}
