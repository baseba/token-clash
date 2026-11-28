import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { LoadingScreen } from '../../components/LoadingScreen.tsx';
import { loadMe, me, signedOut } from '../../state/session.ts';
import { Landing } from './Landing.tsx';

export function SignedIn(props: { loadingText: string; children: JSX.Element }) {
  loadMe();
  return (
    <Show
      when={me()}
      fallback={
        <Show when={signedOut()} fallback={<LoadingScreen text={props.loadingText} />}>
          <Landing />
        </Show>
      }
    >
      {props.children}
    </Show>
  );
}
