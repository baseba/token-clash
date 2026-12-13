import { createEffect, Repeat, Show } from 'solid-js';
import { AvatarPic } from '../../../trainer/AvatarPic.tsx';
import { Glyph } from '../../../ui/Glyph.tsx';
import { SkinTitle } from '../TrainerName.tsx';
import { AI_LABEL } from '../../../lib/battle.ts';
import { aiColor, capitalize, initialOf, nameSize, trainerShort, trainerTitle } from '../names.ts';
import type { DrawSlot, TournamentBoard } from './board.ts';
import { advanceTarget, entryName, entryOf, matchAt, matchNumber, playsIn, roundState, runnerUp, seedOf, upcomingMatch, type Tournament, type TournamentMatch, type TournamentSeat } from './tournament.ts';

type Side = 'seatA' | 'seatB';

function DrawingSlot(props: { round: number; side: Side; name: string }) {
  return (
    <div class="bk-slot is-drawing" data-round={props.round} data-side={props.side}>
      <span class="bk-seed" />
      <span class="bk-av is-empty" aria-hidden="true">
        ?
      </span>
      <span class="bk-who">
        <span class="bk-name">{props.name}</span>
        <small class="bk-sub">Sorteando</small>
      </span>
      <span class="bk-mark" />
    </div>
  );
}

function SlotSub(props: { seat: TournamentSeat | null }) {
  return (
    <Show when={props.seat} fallback="Espera ganador">
      {(seat) => (
        <Show when={seat().ai} fallback={<Show when={seat().avatar} fallback={`${seat().wins}V ${seat().losses}D`}>{(avatar) => <SkinTitle avatar={avatar()} inline />}</Show>}>
          {(level) => (
            <>
              <Glyph name="robot" />
              {` ${capitalize(trainerTitle(seat().name) ?? AI_LABEL[level()] ?? 'IA')}`}
            </>
          )}
        </Show>
      )}
    </Show>
  );
}

function SlotAvatar(props: { seat: TournamentSeat | null }) {
  return (
    <Show
      when={props.seat?.avatar}
      fallback={
        <span class={`bk-av${props.seat?.ai ? ' is-ai' : ''}${props.seat ? '' : ' is-empty'}`} aria-hidden="true" style={props.seat?.ai ? { background: aiColor(props.seat.name) } : undefined}>
          <Show when={props.seat} fallback="?">
            {(seat) => (
              <Show when={seat().ai} fallback={initialOf(seat().name)}>
                <Glyph name="robot" />
              </Show>
            )}
          </Show>
        </span>
      }
    >
      <span class="bk-av has-sprite" aria-hidden="true">
        <AvatarPic avatar={props.seat?.avatar} size="sm" frame={props.seat?.frame} />
      </span>
    </Show>
  );
}

function SlotMark(props: { won: boolean; lost: boolean; coinFlip: boolean }) {
  return (
    <span class="bk-mark" aria-label={props.won ? 'Ganó' : props.lost ? 'Perdió' : undefined}>
      <Show when={props.won} fallback={props.lost ? '✕' : ''}>
        <Show when={props.coinFlip} fallback="✓">
          <span data-tip="Empate: avanzó por sorteo">
            <Glyph name="coin" />
          </span>
        </Show>
      </Show>
    </span>
  );
}

function BracketSlot(props: { tournament: Tournament; match: TournamentMatch; side: Side; round: number; landing: boolean; advanced: boolean }) {
  const index = () => props.match[props.side];
  const seat = () => {
    const at = index();
    return at === null ? null : (props.tournament.seats[at] ?? null);
  };
  const seed = () => {
    const at = index();
    return at !== null && seat() ? seedOf(props.tournament, at) : '';
  };
  const nameClass = () => {
    const shown = seat();
    const size = shown && nameSize(shown.name);
    return size ? ` ${size}` : '';
  };
  const label = () => {
    const at = index();
    return at !== null && seat() ? entryName(props.tournament, at, trainerShort) : 'Por definir';
  };
  const done = () => props.match.winner !== null;
  const won = () => done() && props.match.winner === index();
  const className = () =>
    ['bk-slot', seat() ? '' : 'is-tbd', seat() && index() === entryOf(props.tournament, props.tournament.you) ? 'is-you' : '', won() ? 'won' : '', done() && !won() ? 'lost' : '', props.landing ? 'is-landed' : '', props.advanced ? 'just-advanced' : '']
      .filter(Boolean)
      .join(' ');
  return (
    <div class={className()} data-round={props.round} data-side={props.side}>
      <span class="bk-seed">{seed()}</span>
      <SlotAvatar seat={seat()} />
      <span class="bk-who" title={seat()?.name}>
        <span class={`bk-name${nameClass()}`}>{label()}</span>
        <small class="bk-sub">
          <SlotSub seat={seat()} />
        </small>
      </span>
      <SlotMark won={won()} lost={done() && !won() && Boolean(seat())} coinFlip={props.match.coinFlip} />
    </div>
  );
}

function MatchStatus(props: { match: TournamentMatch; live: boolean; next: boolean; mine: boolean; hidden: boolean }) {
  return (
    <Show
      when={props.live}
      fallback={
        <Show
          when={props.match.winner !== null}
          fallback={
            <Show when={props.next} fallback={<span class="bk-status">{props.hidden ? 'Sorteando' : props.match.seatA !== null && props.match.seatB !== null ? 'En espera' : '—'}</span>}>
              <span class="bk-status is-next">Próxima</span>
            </Show>
          }
        >
          <a class="bk-status is-done" href={`/b/${props.match.challengeId}`} data-link="">
            Ver pelea
          </a>
        </Show>
      }
    >
      <a class="bk-status is-live" href={`/b/${props.match.challengeId}`} data-link="">
        <i class="bk-dot" />
        {props.mine ? 'Entrar' : 'Mirar'}
      </a>
    </Show>
  );
}

function BracketMatch(props: { board: TournamentBoard; round: number; index: number }) {
  const tournament = () => props.board.shown();
  const match = () => tournament().rounds[props.round].matches[props.index];
  const hidden = () => props.board.drawSlots() !== null && props.round === 0;
  const live = () => tournament().current?.round === props.round && tournament().current?.index === props.index;
  const next = () => {
    const upcoming = upcomingMatch(tournament());
    return upcoming?.round === props.round && upcoming.index === props.index;
  };
  const mine = () => !hidden() && playsIn(tournament(), match());
  const last = () => tournament().rounds.length - 1;
  const played = () => {
    const challengeId = props.board.justPlayed();
    return challengeId !== null && match().challengeId === challengeId;
  };
  const advanced = (side: Side) => {
    const challengeId = props.board.justPlayed();
    const from = challengeId === null ? null : matchAt(tournament(), challengeId);
    const target = from && advanceTarget(tournament(), from);
    return Boolean(target && target !== 'trophy' && target.round === props.round && target.index === props.index && target.side === side);
  };
  const drawSlot = (side: Side): DrawSlot | null => props.board.drawSlots()?.[props.index * 2 + (side === 'seatB' ? 1 : 0)] ?? null;
  const slot = (side: Side) => (
    <Show when={hidden() && drawSlot(side)?.phase === 'spinning'} fallback={<BracketSlot tournament={tournament()} match={match()} side={side} round={props.round} landing={hidden() && drawSlot(side)?.phase === 'landing'} advanced={advanced(side)} />}>
      <DrawingSlot round={props.round} side={side} name={drawSlot(side)?.name ?? '…'} />
    </Show>
  );
  return (
    <div class={['bk-cell', props.round === last() ? 'is-solo' : props.index % 2 ? 'is-bottom' : 'is-top', match().winner !== null ? 'is-decided' : '', match().winner !== null && match().winner === tournament().you ? 'is-your-path' : ''].filter(Boolean).join(' ')}>
      <div class={['bk-match', live() ? 'is-live' : '', next() ? 'is-next' : '', mine() ? 'is-mine' : '', match().winner !== null ? 'is-done' : '', played() ? 'just-played' : ''].filter(Boolean).join(' ')}>
        <div class="bk-head">
          <span>{`Pelea ${matchNumber(tournament(), props.round, props.index)}`}</span>
          <MatchStatus match={match()} live={live()} next={next()} mine={mine()} hidden={hidden()} />
        </div>
        {slot('seatA')}
        {slot('seatB')}
      </div>
    </div>
  );
}

function ChampionColumn(props: { board: TournamentBoard }) {
  const tournament = () => props.board.shown();
  const champion = () => {
    const seat = tournament().champion;
    return seat === null ? null : (tournament().seats[seat] ?? null);
  };
  const championName = () => {
    const entry = tournament().champion;
    return entry === null ? '¿Quién será?' : entryName(tournament(), entry);
  };
  const advanced = () => {
    const challengeId = props.board.justPlayed();
    const from = challengeId === null ? null : matchAt(tournament(), challengeId);
    return Boolean(from && advanceTarget(tournament(), from) === 'trophy');
  };
  return (
    <div class="bk-col bk-champ">
      <div class="bk-round">
        <b>Campeón</b>
        <small>{champion() ? '¡Terminado!' : 'Por decidir'}</small>
      </div>
      <div class="bk-matches">
        <div class={`bk-cell is-solo${champion() ? ' is-decided' : ''}`}>
          <div class={`bk-trophy${champion() ? ' has-champ' : ''}${tournament().champion !== null && tournament().champion === entryOf(tournament(), tournament().you) ? ' is-you' : ''}${advanced() ? ' just-advanced' : ''}`}>
            <span class="bk-cup" aria-hidden="true">
              <Glyph name="trophy" />
            </span>
            <Show when={champion()}>
              {(seat) => (
                <span class={`bk-av big${seat().ai ? ' is-ai' : ''}`} aria-hidden="true" style={seat().ai ? { background: aiColor(seat().name) } : undefined}>
                  <Show when={seat().ai} fallback={initialOf(seat().name)}>
                    <Glyph name="robot" />
                  </Show>
                </span>
              )}
            </Show>
            <b class="bk-champ-name">{championName()}</b>
            <Show when={runnerUp(tournament())} fallback={<small class="muted">{`${tournament().size} jugadores · ${tournament().total} peleas`}</small>}>
              {(second) => (
                <small class="muted">
                  <Glyph name="medal2" />
                  {` ${second()}`}
                </small>
              )}
            </Show>
          </div>
        </div>
      </div>
    </div>
  );
}

function BracketProgress(props: { tournament: Tournament }) {
  return (
    <div class="bk-top">
      <div class="bk-progress" role="progressbar" aria-valuemin={0} aria-valuemax={props.tournament.total} aria-valuenow={props.tournament.played}>
        <i style={{ width: `${(props.tournament.played / props.tournament.total) * 100}%` }} />
      </div>
      <span class="muted small">{`${props.tournament.played} de ${props.tournament.total} peleas`}</span>
      <span class="bk-legend">
        <span>
          <i class="bk-dot" />
          En vivo
        </span>
        <span class="lg-win">✓ Avanza</span>
        <Show when={props.tournament.you !== null}>
          <span class="lg-you">★ Tu camino</span>
        </Show>
        <span>
          <Glyph name="robot" /> IA
        </span>
      </span>
    </div>
  );
}

function scrollToPlayed(wrap: HTMLElement) {
  const match = wrap.querySelector<HTMLElement>('.bk-match.just-played');
  if (!match || wrap.scrollWidth <= wrap.clientWidth) return;
  const left = match.getBoundingClientRect().left - wrap.getBoundingClientRect().left + wrap.scrollLeft - wrap.clientWidth / 2 + match.offsetWidth / 2;
  wrap.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
}

export function TournamentBracket(props: { board: TournamentBoard }) {
  const tournament = () => props.board.shown();
  let wrap!: HTMLDivElement;
  createEffect(
    () => props.board.justPlayed() !== null,
    (celebrating) => {
      if (celebrating && props.board.takeScroll()) scrollToPlayed(wrap);
    },
  );
  return (
    <div class="bracket-box">
      <BracketProgress tournament={tournament()} />
      <div ref={wrap} class="bracket-wrap">
        <div class={`bracket rounds-${tournament().rounds.length} size-${tournament().size}`}>
          <Repeat count={tournament().rounds.length}>
            {(round) => (
              <div class={`bk-col is-${roundState(tournament(), round)}`}>
                <div class="bk-round">
                  <b>{tournament().rounds[round].name}</b>
                  <small>{`${tournament().rounds[round].matches.filter((match) => match.winner !== null).length}/${tournament().rounds[round].matches.length} jugadas`}</small>
                </div>
                <div class="bk-matches">
                  <Repeat count={tournament().rounds[round].matches.length}>{(index) => <BracketMatch board={props.board} round={round} index={index} />}</Repeat>
                </div>
              </div>
            )}
          </Repeat>
          <ChampionColumn board={props.board} />
        </div>
      </div>
    </div>
  );
}
