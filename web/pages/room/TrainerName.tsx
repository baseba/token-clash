import { Show } from 'solid-js';
import { capitalize, nameSize, trainerShort, trainerTitle } from './names.ts';
import { skinName, trainerLabel } from '../../trainer/trainers.ts';
import { Glyph } from '../../ui/Glyph.tsx';

export function SkinTitle(props: { avatar: string; inline?: boolean }) {
  return (
    <Show
      when={props.inline}
      fallback={
        <small class="trainer-title skin-title" data-tip={trainerLabel(props.avatar)}>
          {skinName(props.avatar)}
        </small>
      }
    >
      <span class="trainer-title skin-title" data-tip={trainerLabel(props.avatar)}>
        {skinName(props.avatar)}
      </span>
    </Show>
  );
}

function NameTitle(props: { difficulty: string | null; avatar: string | null | undefined }) {
  return (
    <Show when={props.difficulty} fallback={<Show when={props.avatar}>{(avatar) => <SkinTitle avatar={avatar()} />}</Show>}>
      {(difficulty) => (
        <small class="trainer-title is-ai">
          <Glyph name="robot" />
          {` ${capitalize(difficulty())}`}
        </small>
      )}
    </Show>
  );
}

export function TrainerName(props: { name: string; avatar?: string | null; class?: string }) {
  const difficulty = () => trainerTitle(props.name);
  const titled = () => Boolean(difficulty() || props.avatar);
  return (
    <Show when={titled()} fallback={<b class={[props.class, nameSize(props.name)].filter(Boolean).join(' ') || undefined}>{props.name}</b>}>
      <span class={`trainer-name${props.class ? ` ${props.class}` : ''}`}>
        <b class={nameSize(props.name) ?? undefined}>{trainerShort(props.name)}</b>
        <NameTitle difficulty={difficulty()} avatar={props.avatar} />
      </span>
    </Show>
  );
}
