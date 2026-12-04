import type { JSX } from '@solidjs/web';
import { Glyph } from './Glyph.tsx';

export function SearchField(props: Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <label class="search-field">
      <Glyph name="search" />
      <input type="search" {...props} />
    </label>
  );
}
