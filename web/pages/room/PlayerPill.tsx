import { Show } from 'solid-js';
import { AvatarPic } from '../../trainer/AvatarPic.tsx';
import { TrainerName } from './TrainerName.tsx';

export interface PlayerPillSide {
  name: string;
  avatar?: string | null;
  frame?: string | null;
}

export function PlayerPill(props: { side: PlayerPillSide; by: 'me' | 'foe'; you?: boolean }) {
  return (
    <span class={`who who-pill by-${props.by}`}>
      <AvatarPic avatar={props.side.avatar} size="sm" frame={props.side.frame} />
      <TrainerName name={props.side.name} avatar={props.side.avatar} />
      <Show when={props.you}>
        <span class="chip match-you">Tú</span>
      </Show>
    </span>
  );
}
