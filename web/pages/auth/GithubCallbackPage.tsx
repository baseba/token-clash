import { createSignal, onCleanup, Show, untrack } from 'solid-js';
import { useLocation, useNavigate } from '@solidjs/router';
import { api } from '../../api/client.ts';
import type { Signed } from '../../components/auth/LoginCard.tsx';
import { LoadingScreen } from '../../components/LoadingScreen.tsx';
import { takeGithubReturn, type GithubGrant, type GithubIntent } from '../../lib/github.ts';
import { rememberSession, setMe, type Me } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';

type Outcome = { next: string } | { problem: string };

async function logIn(grant: GithubGrant): Promise<string> {
  const signed = await api<Signed>('/api/login/github', { method: 'POST', body: grant });
  rememberSession(signed.token);
  setMe(signed.me);
  toast(`Hola de nuevo, ${signed.me.name}`);
  return '/';
}

async function link(grant: GithubGrant): Promise<string> {
  const linked = (await api<{ me: Me }>('/api/me/github', { method: 'PUT', body: grant })).me;
  setMe(linked);
  toast(`Listo: ahora entras también con GitHub @${linked.github}`);
  return '/perfil';
}

let lastReturn: { search: string; intent: GithubIntent; outcome: Promise<Outcome> } | null = null;

function finishGithubReturn(search: string) {
  if (lastReturn?.search === search) return lastReturn;
  const back = takeGithubReturn(search);
  const outcome: Promise<Outcome> = back.ok
    ? (back.intent === 'login' ? logIn : link)({ code: back.code, codeVerifier: back.codeVerifier }).then(
        (next) => ({ next }),
        (failure: Error) => ({ problem: failure.message }),
      )
    : Promise.resolve({ problem: back.problem });
  lastReturn = { search, intent: back.intent, outcome };
  return lastReturn;
}

export function GithubCallbackPage() {
  document.title = 'GitHub · Token Clash';
  const navigate = useNavigate();
  const location = useLocation();
  const { intent, outcome } = finishGithubReturn(untrack(() => location.search));
  const [problem, setProblem] = createSignal<string | null>(null);
  let alive = true;
  onCleanup(() => (alive = false));
  outcome.then((done) => {
    if (!alive) return;
    if ('next' in done) navigate(done.next, { replace: true });
    else setProblem(done.problem);
  });
  return (
    <Show when={problem()} fallback={<LoadingScreen text="Volviendo de GitHub…" />}>
      {(message) => (
        <div class="card banner github-problem">
          <h2>{intent === 'login' ? 'No pudimos entrar con GitHub' : 'No pudimos vincular tu GitHub'}</h2>
          <p class="muted">{message()}</p>
          <a class="btn primary" href={intent === 'login' ? '/' : '/perfil'} data-link>
            Volver
          </a>
        </div>
      )}
    </Show>
  );
}
