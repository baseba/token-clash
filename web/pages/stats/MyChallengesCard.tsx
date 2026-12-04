import { createSignal, For, Match, onCleanup, Show, Switch } from 'solid-js';
import { api } from '../../api/client.ts';
import { Glyph } from '../../ui/Glyph.tsx';
import { LoadingScreen } from '../../ui/LoadingScreen.tsx';
import { ModeGlyph } from '../../ui/ModeGlyph.tsx';
import { plural } from '../../lib/format.ts';
import { Fold } from './Fold.tsx';
import type { ChallengeHistory, PastChallenge, PastTournament } from './stats.ts';

const HISTORY_PAGE = 6;
const ENDED_STATUS: Record<string, string> = { cancelled: 'Cancelado', expired: 'Vencida' };

const rivalsOf = (challenge: PastChallenge): string => (challenge.opponentPartner ? `${challenge.opponent} y ${challenge.opponentPartner}` : `${challenge.opponent}`);

const challengeLabel = (challenge: PastChallenge): string => {
  if (!challenge.opponent) return challenge.visibility === 'public' ? 'Sala pública · esperando rival' : 'Sala privada · esperando rival';
  return challenge.partner ? `Con ${challenge.partner} vs ${rivalsOf(challenge)}` : `vs ${rivalsOf(challenge)}`;
};

function challengeStatus(challenge: PastChallenge): [tone: string, text: string] {
  if (challenge.status === 'finished') return challenge.won ? ['w', 'Ganaste'] : ['l', 'Perdiste'];
  if (challenge.status === 'active') return ['pulse', 'En curso'];
  if (challenge.status === 'open') return ['muted', 'Abierta'];
  return ['muted', ENDED_STATUS[challenge.status] ?? 'Cortado'];
}

function ChallengeItem(props: { challenge: PastChallenge }) {
  return (
    <a class="item" href={`/b/${props.challenge.id}`} data-link="">
      <span>
        {challengeLabel(props.challenge)}
        <span class="muted small">
          {' · '}
          <ModeGlyph mode={props.challenge.mode} />
        </span>
      </span>
      <span class={challengeStatus(props.challenge)[0]}>{challengeStatus(props.challenge)[1]}</span>
    </a>
  );
}

function TournamentStatus(props: { tournament: PastTournament }) {
  return (
    <Switch fallback={<span class="muted">{props.tournament.reached ? `Llegaste a ${props.tournament.reached === 'Final' ? 'la Final' : props.tournament.reached}` : 'Terminado'}</span>}>
      <Match when={props.tournament.status === 'open'}>
        <span class="muted">Esperando jugadores</span>
      </Match>
      <Match when={props.tournament.status === 'running'}>
        <span class="pulse">En juego</span>
      </Match>
      <Match when={props.tournament.champion}>
        <span class="w">
          <Glyph name="trophy" /> Campeón
        </span>
      </Match>
    </Switch>
  );
}

function TournamentItem(props: { tournament: PastTournament }) {
  return (
    <a class="item" href={`/t/${props.tournament.id}`} data-link="">
      <span>
        {`Torneo de ${props.tournament.size}`}
        <span class="muted small">
          {' · '}
          <ModeGlyph mode={props.tournament.mode} />
          {` · ${plural(props.tournament.humans, 'jugador', 'jugadores')}`}
        </span>
      </span>
      <TournamentStatus tournament={props.tournament} />
    </a>
  );
}

export function MyChallengesCard() {
  const [challenges, setChallenges] = createSignal<PastChallenge[]>([]);
  const [tournaments, setTournaments] = createSignal<PastTournament[]>([]);
  const [phase, setPhase] = createSignal<'loading' | 'ready' | 'failed'>('loading');
  const [hasMore, setHasMore] = createSignal(false);
  const [fetching, setFetching] = createSignal(false);
  let list!: HTMLDivElement;
  let observer: IntersectionObserver | undefined;
  let offset = 0;
  let pending = false;
  let current = true;
  onCleanup(() => {
    current = false;
    observer?.disconnect();
  });

  const fetchPage = async () => {
    if (pending) return;
    pending = true;
    try {
      const page = await api<ChallengeHistory>(`/api/me/challenges?offset=${offset}&limit=${HISTORY_PAGE}`);
      if (!current) return;
      if (!offset) setTournaments(page.tournaments ?? []);
      offset += page.challenges.length;
      setChallenges((shown) => [...shown, ...page.challenges]);
      setHasMore(page.hasMore);
      setPhase('ready');
    } catch {
      if (current && !offset) setPhase('failed');
    } finally {
      pending = false;
      if (current) setFetching(false);
    }
  };
  const loadMore = () => {
    if (pending || !hasMore()) return;
    setFetching(true);
    void fetchPage();
  };
  const watch = (sentinel: HTMLDivElement) => {
    observer ??= new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && loadMore(), { root: list, rootMargin: '0px 0px 120px 0px' });
    observer.observe(sentinel);
  };
  void fetchPage();

  return (
    <Fold title="Tus batallas" icon="swords">
      <div ref={list} class="list history-list">
        <Switch>
          <Match when={phase() === 'loading'}>
            <LoadingScreen text="Cargando…" compact />
          </Match>
          <Match when={phase() === 'failed'}>
            <p class="muted">No pude cargar tus batallas.</p>
          </Match>
          <Match when={!challenges().length}>
            <p class="muted">Todavía no hay batallas. ¡Busca rival!</p>
          </Match>
        </Switch>
        <For each={challenges()}>{(challenge) => <ChallengeItem challenge={challenge} />}</For>
        <Show when={hasMore()}>
          <div ref={watch} class="history-more" aria-hidden="true">
            {fetching() ? 'Cargando…' : ''}
          </div>
        </Show>
      </div>
      <div class="my-tours" hidden={!tournaments().length}>
        <h3>
          <Glyph name="trophy" /> Tus torneos
        </h3>
        <div class="list">
          <For each={tournaments()}>{(tournament) => <TournamentItem tournament={tournament} />}</For>
        </div>
      </div>
    </Fold>
  );
}
