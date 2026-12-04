import { notifier } from '../../../state/audio.ts';
import { isSeated, type Tournament } from './tournament.ts';

const isFull = (tournament: Pick<Tournament, 'seats' | 'size'>): boolean => tournament.seats.length === tournament.size;

export function createTournamentAlerts(initial: Tournament) {
  let wasFull = isFull(initial);
  let waitingOnYou = false;
  let times = 0;
  return {
    check(tournament: Tournament) {
      const seated = tournament.status === 'open' && isSeated(tournament);
      const full = isFull(tournament);
      if (seated && full && !wasFull) notifier.notify(`tour-full:${tournament.id}:${++times}`, '¡Tu torneo se llenó!', `Los ${tournament.size} asientos están ocupados. Aprieta «¡Estoy listo!» para empezar.`);
      wasFull = full;
      const you = tournament.you;
      const onlyYou = seated && full && you !== null && !tournament.seats[you].ready && tournament.seats.every((seat, i) => i === you || seat.ready);
      if (onlyYou && !waitingOnYou) notifier.notify(`tour-ready:${tournament.id}:${++times}`, 'Solo faltas tú', 'Todos en el torneo están listos. Aprieta «¡Estoy listo!» para que parta.');
      waitingOnYou = onlyYou;
    },
  };
}
