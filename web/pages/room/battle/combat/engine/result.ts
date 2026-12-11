import { trainerShort } from '../../../names.ts';
import type { BattleSide, BattleState, Challenge } from '../../battle.ts';

export type ResultKind = 'win' | 'lose' | 'draw' | 'watch';

export interface ResultView {
  kind: ResultKind;
  champion: boolean;
  title: string;
  sub: string;
  icon: string;
  winner: number | null;
  sides: BattleSide[];
  pairs: [string, string] | null;
  quote: { avatar: string; text: string } | null;
  footnote: string;
}

const nextRound = (next: string | null): string | null => (next === 'Final' ? 'la Final' : next);

export function resultView(challenge: Pick<Challenge, 'tournament' | 'staging'>, view: Pick<BattleState, 'sides'>, you: number | null, mine: number, winner: number | null, pairs: [string, string] | null = null): ResultView {
  const watching = you == null;
  const kind: ResultKind = winner === null ? 'draw' : watching ? 'watch' : you === winner ? 'win' : 'lose';
  const tour = challenge.tournament;
  const nameOf = (side: number): string => pairs?.[side] ?? view.sides[side]?.name ?? '';
  const winnerName = winner === null ? '' : nameOf(winner);
  const loser = winner === null ? null : nameOf(1 - winner);
  const rival = trainerShort(nameOf(1 - mine));
  const champion = Boolean(tour?.final) && winner !== null;
  const title = { win: champion ? '¡CAMPEÓN!' : '¡VICTORIA!', lose: 'DERROTA', draw: 'EMPATE', watch: pairs ? `¡Ganan ${winnerName}!` : `¡Gana ${winnerName}!` }[kind];
  const sub = tour
    ? {
        win: champion ? '¡Ganaste el torneo!' : `Avanzas a ${nextRound(tour.next)}.`,
        lose: `${rival} sigue en el torneo. Quedaste fuera en ${tour.round}.`,
        draw: 'Empate: el que avanza se decide por sorteo.',
        watch: champion ? `${winnerName} es campeón del torneo · ${loser} queda segundo.` : `${winnerName} avanza a ${nextRound(tour.next)} · ${loser} queda fuera.`,
      }[kind]
    : pairs
      ? { win: `Le ganaron a ${rival}.`, lose: `${rival} ganaron esta vez.`, draw: 'Nadie quedó en pie.', watch: `${pairs[0]} vs ${pairs[1]}` }[kind]
      : { win: `Venciste a ${rival}.`, lose: `${rival} ganó esta vez.`, draw: 'Nadie quedó en pie.', watch: `${trainerShort(view.sides[0].name)} vs ${trainerShort(view.sides[1].name)}` }[kind];
  const staging = challenge.staging;
  const says = staging?.guestSays && kind !== 'watch' ? (kind === 'win' ? staging.guestSays.lose : staging.guestSays.win) : null;
  return {
    kind,
    champion,
    title,
    sub,
    icon: { win: 'trophy', lose: 'skull', draw: 'draw', watch: champion ? 'trophy' : 'flag' }[kind],
    winner,
    sides: view.sides,
    pairs,
    quote: staging && says ? { avatar: staging.guestAvatar, text: `«${says}»` } : null,
    footnote: tour ? 'Siguen las llaves del torneo' : 'Toca para cerrar',
  };
}
