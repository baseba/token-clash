import { createSignal, onCleanup, Show, untrack } from 'solid-js';
import { useLocation, useNavigate } from '@solidjs/router';
import { api } from '../../api/client.ts';
import type { Signed } from '../../components/auth/LoginCard.tsx';
import { LoadingScreen } from '../../components/LoadingScreen.tsx';
import { poketokenbarReturn, takeGithubReturn, type GithubGrant, type GithubIntent, type GithubReturn } from '../../lib/github.ts';
import { loadMe, me, rememberSession, setMe, type Me } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';

type Outcome = { next: string } | { problem: string };

const SWITCHED_TRAINER = 'Cambiaste de entrenador mientras ibas a GitHub. Vuelve a intentarlo desde tu perfil.';

async function logIn(grant: GithubGrant): Promise<string> {
  const signed = await api<Signed>('/api/login/github', { method: 'POST', body: grant });
  rememberSession(signed.token);
  setMe(signed.me);
  toast(`Hola de nuevo, ${signed.me.name}`);
  return '/';
}

async function link(grant: GithubGrant, trainerId: string | undefined): Promise<string> {
  if (!untrack(me)) await loadMe();
  if (!trainerId || untrack(me)?.id !== trainerId) throw new Error(SWITCHED_TRAINER);
  const linked = (await api<{ me: Me }>('/api/me/github', { method: 'PUT', body: grant })).me;
  setMe(linked);
  toast(`Listo: ahora entras también con GitHub @${linked.github}`);
  return '/perfil';
}

function redeem({ intent, code, codeVerifier, trainerId }: Extract<GithubReturn, { ok: true }>): Promise<string> {
  return intent === 'login' ? logIn({ code, codeVerifier }) : link({ code, codeVerifier }, trainerId);
}

let lastReturn: { search: string; intent: GithubIntent; outcome: Promise<Outcome> } | null = null;

function finishGithubReturn(search: string) {
  if (lastReturn?.search === search) return lastReturn;
  const back = takeGithubReturn(search);
  const outcome: Promise<Outcome> = back.ok
    ? redeem(back).then(
        (next) => ({ next }),
        (failure: Error) => ({ problem: failure.message }),
      )
    : Promise.resolve({ problem: back.problem });
  lastReturn = { search, intent: back.intent, outcome };
  return lastReturn;
}

export function GithubCallbackPage() {
  document.title = 'GitHub · Token Clash';
  const routerLocation = useLocation();
  const search = untrack(() => routerLocation.search);
  const appReturn = poketokenbarReturn(search);
  if (appReturn) {
    location.replace(appReturn);
    return (
      <div class="card banner" role="status">
        <h2>Volviendo a PokeTokenBar…</h2>
        <p class="muted">Si la app ya se abrió, puedes cerrar esta ventana.</p>
      </div>
    );
  }
  return <GithubReturnToWeb search={search} />;
}

function GithubReturnToWeb(props: { search: string }) {
  const navigate = useNavigate();
  const { intent, outcome } = finishGithubReturn(props.search);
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
