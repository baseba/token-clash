import { MODE_ICON, MODE_LABEL, type BattleMode } from '../lib/battle.ts';
import { Glyph } from './Glyph.tsx';

export function ModeGlyph(props: { mode: string | null | undefined }) {
  const mode = (): BattleMode => (props.mode === 'random' ? 'random' : 'team');
  return <Glyph name={MODE_ICON[mode()]} label={MODE_LABEL[mode()]} />;
}
