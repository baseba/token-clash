import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';

export function TextField(props: JSX.InputHTMLAttributes<HTMLInputElement> & { id: string; label: string }) {
  const input = omit(props, 'label');
  return (
    <div class="field">
      <label for={props.id}>{props.label}</label>
      <input type="text" autocapitalize="none" spellcheck="false" {...input} />
    </div>
  );
}
