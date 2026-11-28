import { Show } from 'solid-js';
import { compact } from '../../lib/format.ts';
import { me } from '../../state/session.ts';
import { ELO_TIP, percent, trainerPath, type RankedTrainer, type Standing } from './stats.ts';

export const isMe = (trainer: { id: string }): boolean => me()?.id === trainer.id;

export const trainerMeta = (trainer: RankedTrainer): string => `${trainer.rosterSize} Pokémon · ${trainer.shinies} shiny · ${compact(trainer.totalTokens)} tokens`;

export function TrainerLink(props: { id: string | null; name: string }) {
  return (
    <Show when={props.id} fallback={props.name}>
      {(id) => (
        <a class="trainer-link" href={trainerPath(id())} data-link="">
          {props.name}
        </a>
      )}
    </Show>
  );
}

export function WinLoss(props: { trainer: Pick<Standing, 'wins' | 'losses'> }) {
  return (
    <span class="record">
      <span class="w">{`${props.trainer.wins}V`}</span> <span class="l">{`${props.trainer.losses}D`}</span>
    </span>
  );
}

export function RateBar(props: { trainer: RankedTrainer }) {
  return (
    <span class="rate" data-tip={props.trainer.games ? `${props.trainer.wins} de ${props.trainer.games} batallas ganadas` : 'Sin batallas todavía'}>
      <span class="rate-bar">
        <i style={{ width: percent(props.trainer.winRate ?? 0) }} />
      </span>
      <span class="rate-num">{percent(props.trainer.winRate)}</span>
    </span>
  );
}

export function EloChip(props: { elo: number }) {
  return (
    <span class="chip" data-tip={ELO_TIP}>
      <b>{String(props.elo)}</b> Elo
    </span>
  );
}

export function YouNote(props: { trainer: { id: string } }) {
  return (
    <Show when={isMe(props.trainer)}>
      <span class="muted small"> (tú)</span>
    </Show>
  );
}
