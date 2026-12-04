import { createMemo } from 'solid-js';
import { glyphs } from '../served.ts';

export function Glyph(props: { name: string; label?: string }) {
  const svg = createMemo(() => glyphs.glyph(props.name, { label: props.label }));
  return <>{svg()}</>;
}
