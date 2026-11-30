import { For, Show } from 'solid-js';
import { ContributorBadge } from '../../components/ContributorBadge.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { WinLoss } from '../../components/WinLoss.tsx';
import { Fold } from './Fold.tsx';
import { ELO_TIP, type RankedTrainer } from './stats.ts';
import { EloChip, isMe, RateBar, TrainerLink, trainerMeta, YouNote } from './Trainers.tsx';

const MEDALS = ['medal1', 'medal2', 'medal3'];

function Podium(props: { top: RankedTrainer[] }) {
  return (
    <div class="podium">
      <For each={props.top}>
        {(trainer, i) => (
          <div class={`podium-card place-${i() + 1}${isMe(trainer) ? ' is-me' : ''}`}>
            <span class="podium-medal" aria-label={`Puesto ${i() + 1}`}>
              <Glyph name={MEDALS[i()]} />
            </span>
            <b class="podium-name">
              <TrainerLink id={trainer.id} name={trainer.name} />
              <YouNote trainer={trainer} />
            </b>
            <ContributorBadge trainer={trainer} />
            <EloChip elo={trainer.elo} />
            <WinLoss trainer={trainer} />
            <RateBar trainer={trainer} />
            <small class="muted">{trainerMeta(trainer)}</small>
          </div>
        )}
      </For>
    </div>
  );
}

export function RankingCard(props: { ranking: RankedTrainer[] }) {
  return (
    <Fold
      title="Ranking"
      icon="trophy"
      note={
        <span class="muted small" data-tip={ELO_TIP}>
          Por Elo · solo batallas entre jugadores
        </span>
      }
    >
      <Show when={props.ranking.length} fallback={<p class="muted">Todavía nadie ha peleado contra otro jugador. Crea un link y estrena el ranking.</p>}>
        <Podium top={props.ranking.slice(0, 3)} />
        <Show when={props.ranking.length > 3}>
          <div class="list rank-list">
            <For each={props.ranking.slice(3)}>
              {(trainer, i) => (
                <div class={`item${isMe(trainer) ? ' is-me' : ''}`}>
                  <span class="row">
                    <span class="rank">{`#${i() + 4}`}</span>
                    <span class="rank-who">
                      <strong>
                        <TrainerLink id={trainer.id} name={trainer.name} />
                        <YouNote trainer={trainer} />
                        <ContributorBadge trainer={trainer} />
                      </strong>
                      <small class="muted">{trainerMeta(trainer)}</small>
                    </span>
                  </span>
                  <span class="row rank-right">
                    <EloChip elo={trainer.elo} />
                    <RateBar trainer={trainer} />
                    <WinLoss trainer={trainer} />
                  </span>
                </div>
              )}
            </For>
          </div>
        </Show>
      </Show>
    </Fold>
  );
}
