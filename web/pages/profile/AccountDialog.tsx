import { createEffect, createMemo, createSignal, Show } from 'solid-js';
import { useLocation } from '@solidjs/router';
import { api } from '../../api/client.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { CommandBlock, syncRenameCommand } from '../../components/auth/HackerGuide.tsx';
import { canSignInElsewhere, me, setMe, type Me } from '../../state/session.ts';
import { toast } from '../../state/toast.ts';
import { AccountCard } from './AccountCard.tsx';
import { useProfileShop } from './profile.ts';

async function rename(name: string): Promise<string | null> {
  const oldName = me()?.name ?? '';
  try {
    const renamed = (await api<{ me: Me }>('/api/me', { method: 'PUT', body: { name } })).me;
    setMe({ ...me()!, ...renamed });
  } catch (failure) {
    toast((failure as Error).message);
    return null;
  }
  toast('Nombre guardado');
  return oldName;
}

function NameForm() {
  const profile = useProfileShop();
  const name = createMemo(() => me()?.name ?? '');
  const [saving, setSaving] = createSignal(false);
  let input!: HTMLInputElement;
  createEffect(
    () => name(),
    (current) => {
      input.value = current;
    },
  );
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const wanted = input.value.trim();
    if (!wanted || wanted === me()?.name) {
      input.value = me()?.name ?? '';
      return;
    }
    if (me()?.hasPassword) return profile.open({ kind: 'rename', name: wanted });
    setSaving(true);
    await rename(wanted);
    setSaving(false);
  };
  return (
    <form class="account-name" onSubmit={save}>
      <label class="account-name-label" for="account-name-input">
        <b>Nombre de entrenador</b>
        <small class="muted">También es tu usuario para entrar.</small>
      </label>
      <div class="account-name-row">
        <input ref={input} id="account-name-input" type="text" maxlength="24" autocomplete="nickname" />
        <button class="btn sm primary" type="submit" disabled={saving()}>
          Guardar
        </button>
      </div>
    </form>
  );
}

export function RenameConfirm(props: { name: string }) {
  const profile = useProfileShop();
  const [busy, setBusy] = createSignal(false);
  const confirm = async () => {
    setBusy(true);
    const oldName = await rename(props.name);
    if (oldName === null) return setBusy(false);
    profile.open({ kind: 'renamed', oldName });
  };
  return (
    <div class="confirm-body rename-confirm">
      <h2>{`¿Cambiar tu nombre a ${props.name}?`}</h2>
      <p>Tu nombre también es tu usuario: desde ahora entras con el nuevo en todos tus dispositivos.</p>
      <p>
        <b>Si activaste el save automático (Modo hacker), deja de subir tu save</b> hasta que actualices el usuario en tu Mac. Te mostramos el comando al confirmar.
      </p>
      <div class="row confirm-actions">
        <button class="btn" type="button" autofocus onClick={() => profile.close()}>
          Cancelar
        </button>
        <button class="btn primary" type="button" disabled={busy()} onClick={confirm}>
          Cambiar nombre
        </button>
      </div>
    </div>
  );
}

export function Renamed(props: { oldName: string }) {
  const profile = useProfileShop();
  const name = () => me()?.name ?? '';
  return (
    <div class="confirm-body rename-confirm">
      <h2>{`Ahora eres ${name()}`}</h2>
      <p>Si activaste el save automático, corre esto en la Terminal de tu Mac. Te pide tu contraseña.</p>
      <CommandBlock text={syncRenameCommand(props.oldName, name())} />
      <div class="row confirm-actions">
        <button class="btn primary" type="button" autofocus onClick={() => profile.close()}>
          Listo
        </button>
      </div>
    </div>
  );
}

export function AccountButton(props: { needsPassword: boolean; onOpen: () => void }) {
  const tip = () => (canSignInElsewhere(me()) ? 'Nombre, contraseña y sesión' : 'Agrega una contraseña para entrar desde otros dispositivos');
  return (
    <button type="button" class={`btn sm ghost account-open${props.needsPassword ? ' needs-password' : ''}`} aria-label="Tu cuenta" data-tip={tip()} onClick={() => props.onOpen()}>
      <Glyph name="gear" />
      <span class="account-open-label"> Cuenta, nombre y contraseña</span>
    </button>
  );
}

export function AccountDialog(props: { ref: (dialog: HTMLDialogElement) => void; onClose: () => void }) {
  const location = useLocation();
  let dialog!: HTMLDialogElement;
  createEffect(
    () => location.hash,
    (hash) => {
      if (hash === '#cuenta' && !dialog.open) dialog.showModal();
    },
  );
  return (
    <dialog
      ref={(element) => {
        dialog = element;
        props.ref(element);
      }}
      class="info-dlg account-dlg"
      aria-label="Tu cuenta"
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      onClose={() => props.onClose()}
    >
      <div class="account-dlg-body">
        <button class="info-close" type="button" aria-label="Cerrar" onClick={() => dialog.close()}>
          ×
        </button>
        <h2>
          <Glyph name="gear" /> Tu cuenta
        </h2>
        <NameForm />
        <Show when={me()?.name} keyed>
          {(name) => <AccountCard name={name} />}
        </Show>
      </div>
    </dialog>
  );
}
