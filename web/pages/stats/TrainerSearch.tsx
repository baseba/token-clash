import { createSignal, For, onCleanup, Show } from 'solid-js';
import { api } from '../../api/client.ts';
import { AvatarPic } from '../../components/AvatarPic.tsx';
import { ContributorBadge } from '../../components/ContributorBadge.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { WinLoss } from '../../components/WinLoss.tsx';
import { matchTrainers, searchable, trainerPath, type DirectoryTrainer } from './stats.ts';
import { isMe } from './Trainers.tsx';

type SearchResults = { query: string; found: DirectoryTrainer[] } | null;

export function TrainerSearch() {
  const [results, setResults] = createSignal<SearchResults>(null);
  let directory: Promise<DirectoryTrainer[]> | null = null;
  let input!: HTMLInputElement;
  let list!: HTMLUListElement;
  let current = true;
  onCleanup(() => (current = false));

  const load = () =>
    (directory ??= api<{ trainers: DirectoryTrainer[] }>('/api/stats/trainers').then(
      (response) => response.trainers,
      () => {
        directory = null;
        return [];
      },
    ));
  const search = async () => {
    const query = input.value;
    if (!searchable(query)) {
      setResults(null);
      return;
    }
    const found = matchTrainers(await load(), query);
    if (current && input.value === query) setResults({ query, found });
  };
  const links = () => [...list.querySelectorAll('a')];
  const onInputKey = (event: KeyboardEvent) => {
    const first = links()[0];
    if (event.key === 'Enter' && first) {
      event.preventDefault();
      first.click();
    } else if (event.key === 'ArrowDown' && first) {
      event.preventDefault();
      first.focus();
    } else if (event.key === 'Escape') {
      input.value = '';
      setResults(null);
    }
  };
  const onResultsKey = (event: KeyboardEvent) => {
    const shown = links();
    const at = shown.indexOf(document.activeElement as HTMLAnchorElement);
    if (at < 0 || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    (event.key === 'ArrowDown' ? shown[at + 1] : (shown[at - 1] ?? input))?.focus();
  };

  return (
    <div class="card trainer-search">
      <label for="trainer-search">
        <Glyph name="cap" />
        <b> Buscar entrenador</b>
        <small class="muted"> Abre el perfil de cualquier jugador</small>
      </label>
      <input
        ref={input}
        id="trainer-search"
        type="search"
        placeholder="Escribe un nombre"
        autocomplete="off"
        aria-controls="trainer-search-results"
        onFocus={load}
        onInput={search}
        onKeyDown={onInputKey}
      />
      <ul ref={list} class="trainer-results" id="trainer-search-results" hidden={!results()} onKeyDown={onResultsKey}>
        <Show when={results()}>
          {(shown) => (
            <For each={shown().found} fallback={<li class="muted trainer-none">{`Nadie se llama «${shown().query.trim()}».`}</li>}>
              {(trainer) => (
                <li>
                  <a class="trainer-result" href={trainerPath(trainer.id)} data-link="">
                    <AvatarPic avatar={trainer.avatar} size="sm" frame={trainer.frame} />
                    <b>{trainer.name}</b>
                    <ContributorBadge trainer={trainer} />
                    <Show when={isMe(trainer)}>
                      <span class="chip match-you">Tú</span>
                    </Show>
                    <WinLoss trainer={trainer} />
                  </a>
                </li>
              )}
            </For>
          )}
        </Show>
      </ul>
    </div>
  );
}
