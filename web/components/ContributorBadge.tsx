import { Show } from 'solid-js';

export const CONTRIBUTOR_TIP = 'Contribuyó con código a Token Clash';

export function ContributorBadge(props: { trainer: { contributor?: boolean } | null | undefined }) {
  return (
    <Show when={props.trainer?.contributor}>
      <span class="chip contributor" data-tip={CONTRIBUTOR_TIP}>
        Contributor
      </span>
    </Show>
  );
}
