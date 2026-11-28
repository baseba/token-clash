import { Show } from 'solid-js';
import { served } from '../served.ts';
import { faceOf } from '../state/faces.ts';

export function TrainerImg(props: { trainer: string; class?: string }) {
  return <img class={`trainer-img${props.class ? ` ${props.class}` : ''}`} src={served(`/trainers/${props.trainer}.png`)} alt="" draggable="false" loading="lazy" />;
}

export function AvatarPic(props: { avatar: string | null | undefined; size?: 'sm' | 'md' | 'lg' | 'xl' | 'seat'; frame?: string | null }) {
  return (
    <Show when={props.avatar}>
      {(avatar) => {
        const face = () => faceOf(avatar());
        const className = () => `avatar avatar-${props.size ?? 'sm'}${face() ? ' has-face' : ''}${props.frame ? ` ring-${props.frame}` : ''}`;
        const style = () => {
          const shown = face();
          return shown ? { '--fx': String(shown.fx), '--fy': String(shown.fy), '--zoom': String(shown.zoom) } : undefined;
        };
        return (
          <span class={className()} style={style()} aria-hidden="true">
            <span class="avatar-clip">
              <TrainerImg trainer={avatar()} />
            </span>
          </span>
        );
      }}
    </Show>
  );
}
