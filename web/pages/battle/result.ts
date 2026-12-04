import { trainerShort } from '../../components/room/names.ts';
import type { BattleSide, BattleState, Challenge } from './battle.ts';

export type ResultKind = 'win' | 'lose' | 'draw' | 'watch';

export interface ResultView {
  kind: ResultKind;
  champion: boolean;
  title: string;
  sub: string;
  icon: string;
  winner: number | null;
  sides: BattleSide[];
  quote: { avatar: string; text: string } | null;
  footnote: string;
}

const nextRound = (next: string | null): string | null => (next === 'Final' ? 'la Final' : next);

export function resultView(challenge: Pick<Challenge, 'tournament' | 'staging'>, view: Pick<BattleState, 'sides'>, you: number | null, mine: number, winner: number | null): ResultView {
  const watching = you == null;
  const kind: ResultKind = winner === null ? 'draw' : watching ? 'watch' : you === winner ? 'win' : 'lose';
  const tour = challenge.tournament;
  const winnerName = winner === null ? '' : (view.sides[winner]?.name ?? '');
  const loser = winner === null ? null : view.sides[1 - winner]?.name;
  const rival = trainerShort(view.sides[1 - mine].name);
  const champion = Boolean(tour?.final) && winner !== null;
  const title = { win: champion ? '¡CAMPEÓN!' : '¡VICTORIA!', lose: 'DERROTA', draw: 'EMPATE', watch: `¡Gana ${winnerName}!` }[kind];
  const sub = tour
    ? {
        win: champion ? '¡Ganaste el torneo!' : `Avanzas a ${nextRound(tour.next)}.`,
        lose: `${rival} sigue en el torneo. Quedaste fuera en ${tour.round}.`,
        draw: 'Empate: el que avanza se decide por sorteo.',
        watch: champion ? `${winnerName} es campeón del torneo · ${loser} queda segundo.` : `${winnerName} avanza a ${nextRound(tour.next)} · ${loser} queda fuera.`,
      }[kind]
    : { win: `Venciste a ${rival}.`, lose: `${rival} ganó esta vez.`, draw: 'Nadie quedó en pie.', watch: `${trainerShort(view.sides[0].name)} vs ${trainerShort(view.sides[1].name)}` }[kind];
  const says = challenge.staging?.guestSays && kind !== 'watch' ? (kind === 'win' ? challenge.staging.guestSays.lose : challenge.staging.guestSays.win) : null;
  return {
    kind,
    champion,
    title,
    sub,
    icon: { win: 'trophy', lose: 'skull', draw: 'draw', watch: champion ? 'trophy' : 'flag' }[kind],
    winner,
    sides: view.sides,
    quote: says ? { avatar: challenge.staging!.guestAvatar, text: `«${says}»` } : null,
    footnote: tour ? 'Siguen las llaves del torneo' : 'Toca para cerrar',
  };
}
