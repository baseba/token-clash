import { createContext, createSignal, useContext } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import { Glyph } from '../../components/Glyph.tsx';
import { storage } from '../../state/storage.ts';

const FOLDS_KEY = 'tc_stats_folds';

export const STATS_OPEN: ReadonlySet<string> = new Set(['Ranking', 'Tus batallas']);

export interface Folds {
  isOpen(title: string): boolean;
  toggle(title: string): void;
}

function savedFolds(): Record<string, boolean> {
  try {
    return JSON.parse(storage.getItem(FOLDS_KEY) || '{}');
  } catch {
    return {};
  }
}

export function createFolds(openByDefault: ReadonlySet<string>): Folds {
  let latest = savedFolds();
  const [saved, setSaved] = createSignal(latest);
  const openIn = (folds: Record<string, boolean>, title: string) => folds[title] ?? openByDefault.has(title);
  return {
    isOpen: (title) => openIn(saved(), title),
    toggle(title) {
      latest = { ...latest, [title]: !openIn(latest, title) };
      setSaved(latest);
      storage.setItem(FOLDS_KEY, JSON.stringify(latest));
    },
  };
}

export const FoldsContext = createContext<Folds | null>(null);

export function Fold(props: { title: string; icon: string; note?: JSX.Element; section?: boolean; children?: JSX.Element }) {
  const folds = useContext(FoldsContext);
  const open = () => !folds || folds.isOpen(props.title);
  const boxClass = () => [!props.section && 'card', folds && 'foldable', !open() && 'is-folded'].filter(Boolean).join(' ') || undefined;
  const toggle = () => folds?.toggle(props.title);
  const title = (head: boolean) => (
    <h2
      class={[head && folds && 'fold-head', folds && 'fold-title'].filter(Boolean).join(' ') || undefined}
      role={folds ? 'button' : undefined}
      tabindex={folds ? 0 : undefined}
      aria-expanded={folds ? (open() ? 'true' : 'false') : undefined}
      onClick={toggle}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        toggle();
      }}
    >
      <Glyph name={props.icon} />
      {` ${props.title}`}
    </h2>
  );
  return (
    <Dynamic component={props.section ? 'section' : 'div'} class={boxClass()}>
      {props.note ? (
        <div class={`row between${folds ? ' fold-head' : ''}`}>
          {title(false)}
          {props.note}
        </div>
      ) : (
        title(true)
      )}
      {props.children}
    </Dynamic>
  );
}
