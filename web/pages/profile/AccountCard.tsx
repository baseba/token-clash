import { createEffect, createSignal, onCleanup, Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { api } from '../../api/client.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { PASSWORD_MIN_LENGTH, passwordProblem } from '../../components/auth/password.ts';
import { TextField } from '../../components/auth/TextField.tsx';
import { githubAvailable, goToGithub } from '../../lib/github.ts';
import { canSignInElsewhere, forgetSession, me, setMe, type Me } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';

function PasswordForm(props: { withCurrent: boolean; onSaved: () => void }) {
  const [problem, setProblem] = createSignal<string | null>(null);
  const [saving, setSaving] = createSignal(false);
  let current: HTMLInputElement | undefined;
  let password!: HTMLInputElement;
  let repeated!: HTMLInputElement;
  createEffect(
    () => undefined,
    () => {
      const focus = setTimeout(() => (current ?? password).focus());
      return () => clearTimeout(focus);
    },
  );
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const withCurrent = props.withCurrent;
    const found = passwordProblem(password.value, repeated.value);
    setProblem(found);
    if (found) return;
    setSaving(true);
    try {
      const body = { password: password.value, ...(withCurrent ? { currentPassword: current?.value ?? '' } : {}) };
      setMe((await api<{ me: Me }>('/api/me/password', { method: 'PUT', body })).me);
      toast(withCurrent ? 'Listo, cambiaste tu contraseña' : 'Listo: ya puedes entrar desde cualquier dispositivo');
      props.onSaved();
    } catch (failure) {
      setProblem((failure as Error).message);
      setSaving(false);
    }
  };
  return (
    <form class="account-form" onSubmit={save}>
      <input type="text" autocomplete="username" value={me()?.name ?? ''} hidden readonly />
      <div class="account-fields">
        <Show when={props.withCurrent}>
          <TextField ref={current} id="acur" label="Contraseña actual" type="password" autocomplete="current-password" required />
        </Show>
        <TextField
          ref={password}
          id="apass"
          label={props.withCurrent ? 'Contraseña nueva' : 'Contraseña'}
          type="password"
          autocomplete="new-password"
          minlength={PASSWORD_MIN_LENGTH}
          placeholder={`Al menos ${PASSWORD_MIN_LENGTH} caracteres`}
          required
        />
        <TextField ref={repeated} id="apass2" label="Repítela" type="password" autocomplete="new-password" required />
        <button class="btn primary" type="submit" disabled={saving()}>
          Guardar
        </button>
      </div>
      <p class="error" hidden={!problem()}>
        {problem()}
      </p>
    </form>
  );
}

function GithubRow() {
  const [busy, setBusy] = createSignal(false);
  const link = async () => {
    setBusy(true);
    try {
      await goToGithub('link');
    } catch (failure) {
      toast((failure as Error).message);
      setBusy(false);
    }
  };
  const unlink = async () => {
    setBusy(true);
    try {
      setMe((await api<{ me: Me }>('/api/me/github', { method: 'DELETE' })).me);
      toast('Desvinculaste tu GitHub');
    } catch (failure) {
      toast((failure as Error).message);
    }
    setBusy(false);
  };
  return (
    <div class="account-head account-github">
      <span class="account-icon" aria-hidden="true">
        <Glyph name="chain" />
      </span>
      <Show
        when={me()?.github}
        fallback={
          <>
            <div class="account-text">
              <b>Entra también con GitHub</b>
              <small>Vincula tu cuenta de GitHub y entra con ella desde cualquier dispositivo, sin escribir la contraseña.</small>
            </div>
            <div class="account-actions">
              <button class="btn sm" type="button" disabled={busy()} onClick={link}>
                Vincular GitHub
              </button>
            </div>
          </>
        }
      >
        {(login) => (
          <>
            <div class="account-text">
              <b>GitHub vinculado: @{login()}</b>
              <small>En otro dispositivo, elige «Entrar con GitHub» al iniciar sesión.</small>
            </div>
            <div class="account-actions">
              <button class="btn sm ghost" type="button" disabled={busy()} onClick={unlink}>
                Desvincular
              </button>
            </div>
          </>
        )}
      </Show>
    </div>
  );
}

export function AccountCard(props: { name: string }) {
  const hasPassword = () => Boolean(me()?.hasPassword);
  const reachable = () => canSignInElsewhere(me());
  const navigate = useNavigate();
  const [open, setOpen] = createSignal(false);
  const [leaving, setLeaving] = createSignal(false);
  let alive = true;
  onCleanup(() => (alive = false));
  const toggle = (label: string) => (
    <button class={`btn sm${reachable() ? '' : ' primary'}`} type="button" aria-expanded={open() ? 'true' : 'false'} onClick={() => setOpen(!open())}>
      {open() ? 'Cancelar' : label}
    </button>
  );
  const logOut = async () => {
    setLeaving(true);
    try {
      await api('/api/logout', { method: 'POST' });
    } catch (failure) {
      if (alive) setLeaving(false);
      return toast((failure as Error).message);
    }
    forgetSession();
    toast('Cerraste sesión en este dispositivo');
    navigate('/');
  };
  const logOutButton = () => (
    <button class="btn sm ghost" type="button" disabled={leaving()} onClick={logOut}>
      Cerrar sesión
    </button>
  );
  return (
    <section class="card account-card" id="cuenta">
      <div class="account-head">
        <Show
          when={hasPassword()}
          fallback={
            <>
              <span class="account-icon" aria-hidden="true">
                <Glyph name="phone" />
              </span>
              <Show
                when={reachable()}
                fallback={
                  <div class="account-text">
                    <b>Juega desde cualquier dispositivo</b>
                    <small>{`Tu cuenta solo vive en este navegador. Con una contraseña entras como ${props.name} desde cualquier lado, con el mismo save, y no la pierdes si borras los datos del navegador.`}</small>
                  </div>
                }
              >
                <div class="account-text">
                  <b>Entras como {props.name} con GitHub desde cualquier dispositivo</b>
                  <small>Agrega una contraseña si también quieres entrar con tu nombre de entrenador.</small>
                </div>
              </Show>
              <div class="account-actions">
                {toggle('Agregar contraseña')}
                <Show when={reachable()}>{logOutButton()}</Show>
              </div>
            </>
          }
        >
          <span class="account-icon" aria-hidden="true">
            <Glyph name="key" />
          </span>
          <div class="account-text">
            <b>Entras como {props.name} desde cualquier dispositivo</b>
            <small>Con tu nombre de entrenador y tu contraseña. Si te cambias el nombre, entras con el nuevo.</small>
          </div>
          <div class="account-actions">
            {toggle('Cambiar contraseña')}
            {logOutButton()}
          </div>
        </Show>
      </div>
      <Show when={open()}>
        <PasswordForm withCurrent={hasPassword()} onSaved={() => setOpen(false)} />
      </Show>
      <Show when={githubAvailable()}>
        <GithubRow />
      </Show>
    </section>
  );
}
