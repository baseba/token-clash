import { createEffect, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Glyph } from '../../../../ui/Glyph.tsx';
import { InfoCard } from './InfoCard.tsx';
import type { Challenge, BattleFighter } from '../battle.ts';

export interface InfoTarget {
  fighter: BattleFighter;
  own: boolean;
  owner: string;
}

function Modal(props: { class: string; open: boolean; onClose: () => void; children: JSX.Element }) {
  let dialog!: HTMLDialogElement;
  createEffect(
    () => props.open,
    (open) => {
      if (open && !dialog.open) dialog.showModal();
      if (!open && dialog.open) dialog.close();
    },
  );
  return (
    <dialog ref={dialog} class={props.class} onClick={(event) => event.target === event.currentTarget && dialog.close()} onClose={() => props.onClose()}>
      {props.children}
    </dialog>
  );
}

export function InfoDialog(props: { target: InfoTarget | null; onClose: () => void }) {
  return (
    <Modal class="info-dlg" open={Boolean(props.target)} onClose={props.onClose}>
      <Show when={props.target}>{(target) => <InfoCard fighter={target().fighter} own={target().own} owner={target().owner} close={props.onClose} />}</Show>
    </Modal>
  );
}

export const forfeitConsequence = (challenge: Pick<Challenge, 'tournament' | 'ai'>): string =>
  challenge.tournament ? 'Quedas fuera del torneo y tu rival avanza.' : challenge.ai ? 'Las peleas contra la IA no cuentan para el ranking.' : 'Cuenta como derrota en el ranking.';

const forfeitOutcome = (challenge: Challenge, rival: string, partner: string | null): string => {
  const wins = challenge.format === 'duo' ? `${rival} ganan esta pelea.` : `${rival} gana esta pelea.`;
  return partner ? `Si ${partner} también se rinde, ${wins}` : wins;
};

export function ForfeitDialog(props: { challenge: Challenge; open: boolean; rival: string; partner: string | null; onClose: () => void; onGiveUp: () => void }) {
  return (
    <Modal class="info-dlg confirm-dlg" open={props.open} onClose={props.onClose}>
      <div class="confirm-body forfeit-confirm">
        <div class="forfeit-flag" aria-hidden="true">
          <Glyph name="flag" />
        </div>
        <h2>¿Te rindes?</h2>
        <p>{forfeitOutcome(props.challenge, props.rival, props.partner)}</p>
        <p class="forfeit-note">{forfeitConsequence(props.challenge)}</p>
        <div class="forfeit-actions">
          <button class="btn primary" type="button" autofocus onClick={() => props.onClose()}>
            Seguir peleando
          </button>
          <button
            class="btn forfeit-give"
            type="button"
            onClick={() => {
              props.onClose();
              props.onGiveUp();
            }}
          >
            <Glyph name="flag" /> Rendirme
          </button>
        </div>
      </div>
    </Modal>
  );
}
