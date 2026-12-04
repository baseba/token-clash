import { createSignal, Show, untrack } from 'solid-js';
import { api } from '../api/client.ts';
import { savestore } from '../served.ts';
import { me, rememberSession, setMe, type Me } from './session.ts';
import { toast } from '../state/toast.ts';
import { Glyph } from '../ui/Glyph.tsx';
import { PASSWORD_MIN_LENGTH, passwordProblem } from './password.ts';
import { TextField } from './TextField.tsx';

export const SAVE_MAX_BYTES = 8 * 1024 * 1024;
const PICK_TEXT = 'o haz clic para elegirlo';

export interface Imported {
  token?: string;
  me: Me;
}

export function ImportCard(props: { onDone?: () => void; compact?: boolean }) {
  const signedIn = untrack(() => Boolean(me()));
  const [problem, setProblem] = createSignal<string | null>(null);
  const [dropText, setDropText] = createSignal(PICK_TEXT);
  const [over, setOver] = createSignal(false);
  let nameInput!: HTMLInputElement;
  let password: HTMLInputElement | undefined;
  let fileInput!: HTMLInputElement;

  const refuse = (message: string, field?: HTMLInputElement) => {
    setProblem(message);
    field?.focus();
  };

  async function handle(file: File | undefined) {
    setProblem(null);
    if (!file) return;
    const name = nameInput.value.trim();
    if (!signedIn && !name) return refuse('Primero ponte un nombre de entrenador.', nameInput);
    const typed = password?.value ?? '';
    const passwordError = signedIn ? null : passwordProblem(typed);
    if (passwordError) return refuse(passwordError, password);
    if (file.size > SAVE_MAX_BYTES) return refuse('Ese archivo pesa más de 8 MB; no parece un save.');
    setDropText('Leyendo…');
    try {
      const save = await file.text();
      const imported = await api<Imported>('/api/import', { method: 'POST', body: { name, save, ...(signedIn ? {} : { password: typed }) } });
      await savestore.rememberSave(save);
      if (imported.token) rememberSession(imported.token);
      setMe(imported.me);
      toast(`¡Listo! ${imported.me.rosterSize} Pokémon importados`);
      props.onDone?.();
    } catch (failure) {
      setProblem((failure as Error).message);
    } finally {
      setDropText(PICK_TEXT);
    }
  }

  const pickWithKeyboard = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    fileInput.click();
  };

  return (
    <div class="card">
      <Show when={!props.compact}>
        <h2>{signedIn ? 'Actualizar tu save' : 'Trae tu equipo'}</h2>
      </Show>
      <div class="field">
        <label for="tname">Nombre de entrenador</label>
        <input ref={nameInput} type="text" id="tname" maxlength={24} placeholder="Ej: Seba" defaultValue={untrack(() => me()?.name || '')} autocomplete="nickname" />
        <Show when={!signedIn}>
          <small class="muted">Es único: con él y tu contraseña entras desde otro dispositivo.</small>
        </Show>
      </div>
      <Show when={!signedIn}>
        <TextField ref={password} id="tpass" label="Contraseña" type="password" autocomplete="new-password" minlength={PASSWORD_MIN_LENGTH} placeholder={`Al menos ${PASSWORD_MIN_LENGTH} caracteres`} />
      </Show>
      <div
        class={`drop${over() ? ' over' : ''}`}
        tabindex="0"
        role="button"
        onClick={() => fileInput.click()}
        onKeyDown={pickWithKeyboard}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          void handle(event.dataTransfer?.files[0]);
        }}
      >
        <strong>
          <Glyph name="box" /> Arrastra aquí tu save de PokeTokenBar
        </strong>
        <span class="muted small">{dropText()}</span>
      </div>
      <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={() => void handle(fileInput.files?.[0])} />
      <p class="error" hidden={!problem()}>
        {problem()}
      </p>
      <ol class="steps">
        <li>
          En PokeTokenBar: Ajustes → Backup &amp; Transfer → Exportar. Arrastra el <code>PokeTokenBar-Save-….json</code>.
        </li>
        <li>
          O directo el archivo vivo: en Finder ⌘⇧G y pega <code>~/Library/Application Support/PokeTokenBar/companion-state.json</code>
        </li>
      </ol>
      <p class="muted small">Solo guardamos números: especie, nivel, rareza, IVs y si es shiny. Nada de tu Mac ni de tus logs.</p>
    </div>
  );
}
