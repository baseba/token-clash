import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { duelInvite } from '../../../public/share-message.js';
import { toastState } from '../../state/toast.ts';
import { InvitePanel } from './InvitePanel.tsx';

const LINK = 'https://token-clash.test/b/abcd';
const invite = duelInvite({ visibility: 'private', mode: 'team', host: { name: 'Blue' } }, LINK);

beforeEach(() => {
  vi.stubGlobal('isSecureContext', true);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => undefined), write: vi.fn(async () => undefined) } });
  vi.stubGlobal('ClipboardItem', class {
    constructor(readonly parts: Record<string, Blob>) {}
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'clipboard');
});

test('the panel previews the invitation as it arrives: one paragraph per block, bold where it is bold, and the link last', () => {
  const panel = render(() => <InvitePanel invite={invite} okMessage="Invitación copiada" />).container.querySelector('.invite')!;
  expect(panel.querySelector('.invite-label')?.textContent).toBe(' Así llega tu invitación');
  expect(panel.querySelector('.invite-label svg.g-chat')).not.toBeNull();
  const paragraphs = [...panel.querySelectorAll('.invite-msg > p')];
  expect(paragraphs.length).toBe(invite.blocks.length + 1);
  expect(paragraphs[1].innerHTML).toBe('🔥 <b>Blue tiró el guante.</b><br>¿Te la puedes?');
  expect(paragraphs[2].querySelectorAll('br').length).toBe(2);
  const link = paragraphs.at(-1)!.querySelector('a')!;
  expect(paragraphs.at(-1)!.textContent).toBe('👉 Aceptar el desafío');
  expect([link.getAttribute('href'), link.target, link.rel]).toEqual([LINK, '_blank', 'noopener']);
});

test('copying the invitation copies the text and the html, and copying the link copies only the link', async () => {
  const view = render(() => <InvitePanel invite={invite} okMessage="Invitación copiada" />);
  const [copyAll, copyLink] = view.container.querySelectorAll<HTMLButtonElement>('.invite-actions > button');
  expect([copyAll.className, copyAll.textContent, copyLink.className, copyLink.textContent]).toEqual(['btn primary', 'Copiar invitación', 'btn ghost sm', 'Copiar solo el link']);
  fireEvent.click(copyAll);
  await vi.waitFor(() => expect(navigator.clipboard.write).toHaveBeenCalledOnce());
  const [[items]] = vi.mocked(navigator.clipboard.write).mock.calls;
  const parts = (items[0] as unknown as { parts: Record<string, Blob> }).parts;
  expect(await parts['text/plain'].text()).toBe(invite.text);
  expect(await parts['text/html'].text()).toBe(invite.html);
  await vi.waitFor(() => {
    flush();
    expect(toastState().message).toBe('Invitación copiada');
  });
  fireEvent.click(copyLink);
  await vi.waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(LINK));
  await vi.waitFor(() => {
    flush();
    expect(toastState().message).toBe('Link copiado');
  });
});
