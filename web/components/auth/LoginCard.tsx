import { createSignal, Show } from 'solid-js';
import { api } from '../../api/client.ts';
import { githubAvailable, goToGithub } from '../../lib/github.ts';
import { me, rememberSession, setMe, type Me } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';
import { TextField } from './TextField.tsx';

export interface Signed {
  token: string;
  me: Me;
}

export function LoginCard(props: { onDone?: () => void }) {
  const [problem, setProblem] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let user!: HTMLInputElement;
  let password!: HTMLInputElement;
  const logIn = async (event: SubmitEvent) => {
    event.preventDefault();
    setProblem(null);
    setBusy(true);
    try {
      const signed = await api<Signed>('/api/login', { method: 'POST', body: { name: user.value, password: password.value } });
      rememberSession(signed.token);
      setMe(signed.me);
      toast(`Hola de nuevo, ${me()!.name}`);
      props.onDone?.();
    } catch (failure) {
      setProblem((failure as Error).message);
      setBusy(false);
      password.select();
    }
  };
  const withGithub = async () => {
    setProblem(null);
    setBusy(true);
    try {
      await goToGithub('login');
    } catch (failure) {
      setProblem((failure as Error).message);
      setBusy(false);
    }
  };
  return (
    <form class="card" onSubmit={logIn}>
      <h2>Entra a tu cuenta</h2>
      <TextField ref={user} id="luser" label="Nombre de entrenador" maxlength={24} autocomplete="username" required />
      <TextField ref={password} id="lpass" label="Contraseña" type="password" autocomplete="current-password" required />
      <button class="btn primary" type="submit" disabled={busy()}>
        Entrar
      </button>
      <p class="error" hidden={!problem()}>
        {problem()}
      </p>
      <p class="muted small">Tu nombre de entrenador y la contraseña que elegiste al crear tu cuenta o en tu perfil.</p>
      <Show when={githubAvailable()}>
        <button class="btn github-signin" type="button" disabled={busy()} onClick={withGithub}>
          Entrar con GitHub
        </button>
        <p class="muted small">Si vinculaste tu GitHub en tu perfil.</p>
      </Show>
    </form>
  );
}
