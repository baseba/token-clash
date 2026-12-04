import { served } from '../served.ts';

const SECTION_TEXT: [prefix: string, text: string][] = [
  ['/b/', 'Preparando la batalla…'],
  ['/t/', 'Cargando el torneo…'],
  ['/cola/', 'Entrando a la cola…'],
  ['/entrenador/', 'Buscando al entrenador…'],
];

const PAGE_TEXT: Record<string, string> = {
  '/coleccion': 'Abriendo tu colección…',
  '/pokedex': 'Abriendo la Pokédex…',
  '/stats': 'Cargando las stats…',
  '/perfil': 'Abriendo tu perfil…',
  '/reciclaje': 'Buscando repetidos en tu save…',
  '/torre': 'Subiendo a la torre…',
};

export function loadingTextFor(path: string): string {
  return SECTION_TEXT.find(([prefix]) => path.startsWith(prefix))?.[1] ?? PAGE_TEXT[path] ?? 'Cargando…';
}

export function LoadingScreen(props: { text: string; compact?: boolean }) {
  return (
    <div class={`loading-screen${props.compact ? ' compact' : ''}`} role="status" aria-live="polite">
      <span class="loading-ball">
        <img src={served('/icons/token-ball.svg')} alt="" draggable="false" />
      </span>
      <p class="loading-text">{props.text}</p>
    </div>
  );
}
