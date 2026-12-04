import { For, Show } from 'solid-js';
import type * as ShareMessage from '../../../public/share-message.js';
import { copy } from '../../ui/clipboard.ts';
import { Glyph } from '../../ui/Glyph.tsx';

export type Invite = ReturnType<typeof ShareMessage.duelInvite>;
type InviteSegment = { text: string; bold: boolean };

const Segments = (props: { segments: InviteSegment[] }) => (
  <For each={props.segments}>{(segment) => (segment.bold ? <b>{segment.text}</b> : segment.text)}</For>
);

export function InvitePanel(props: { invite: Invite; okMessage: string }) {
  return (
    <div class="invite">
      <span class="invite-label">
        <Glyph name="chat" /> Así llega tu invitación
      </span>
      <div class="invite-msg">
        <For each={props.invite.blocks as InviteSegment[][][]}>
          {(lines) => (
            <p>
              <For each={lines}>
                {(segments, index) => (
                  <>
                    <Show when={index() > 0}>
                      <br />
                    </Show>
                    <Segments segments={segments} />
                  </>
                )}
              </For>
            </p>
          )}
        </For>
        <p>
          👉{' '}
          <a href={props.invite.link} target="_blank" rel="noopener">
            {props.invite.action}
          </a>
        </p>
      </div>
      <div class="invite-actions">
        <button class="btn primary" type="button" onClick={() => void copy(props.invite.text, props.okMessage, props.invite.html)}>
          Copiar invitación
        </button>
        <button class="btn ghost sm" type="button" onClick={() => void copy(props.invite.link, 'Link copiado')}>
          Copiar solo el link
        </button>
      </div>
    </div>
  );
}
