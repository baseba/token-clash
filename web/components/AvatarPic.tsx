import { served } from '../served.ts';
import { faceOf } from '../state/faces.ts';

export function AvatarPic(props: { avatar: string; frame?: string | null }) {
  const face = () => faceOf(props.avatar);
  const className = () => `avatar avatar-sm${face() ? ' has-face' : ''}${props.frame ? ` ring-${props.frame}` : ''}`;
  const style = () => {
    const shown = face();
    return shown ? { '--fx': String(shown.fx), '--fy': String(shown.fy), '--zoom': String(shown.zoom) } : undefined;
  };
  return (
    <span class={className()} style={style()} aria-hidden="true">
      <span class="avatar-clip">
        <img class="trainer-img" src={served(`/trainers/${props.avatar}.png`)} alt="" draggable="false" loading="lazy" />
      </span>
    </span>
  );
}
