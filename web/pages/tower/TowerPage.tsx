import { createMemo, createSignal, onCleanup, Show, untrack } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { api } from '../../api/client.ts';
import { LoadingScreen, loadingTextFor } from '../../ui/LoadingScreen.tsx';
import { towerCast, towerMap } from '../../served.ts';
import { music } from '../../state/audio.ts';
import { SignedIn } from '../home/SignedIn.tsx';
import { NEW_CLIMB_PATH, resultKey, sessionFlag, TOWER_PATH, type TowerData, type TowerRun } from './tower.ts';
import { createTower, type Tower } from './tower-store.ts';
import { TowerClimb } from './TowerClimb.tsx';
import { TowerDialogs } from './TowerDialog.tsx';
import { TowerLab } from './TowerLab.tsx';
import { nextShownStep, resultSteps, TowerResults } from './TowerResults.tsx';
import { TowerSummary } from './TowerSummary.tsx';

type TowerLoad = { phase: 'loading' } | { phase: 'failed'; message: string } | { phase: 'ready'; data: TowerData };

function showsResults(run: TowerRun): boolean {
  if (run.status !== 'resting' || sessionFlag.get(resultKey(run))) return false;
  const steps = resultSteps(run);
  if (nextShownStep(steps, 0, run) < steps.length) return true;
  sessionFlag.set(resultKey(run));
  return false;
}

function TowerScreen(props: { tower: Tower; data: TowerData }) {
  const tower = untrack(() => props.tower);
  const data = untrack(() => props.data);
  const { run, last } = data;
  if (!run) {
    music.play('tab:home');
    return last && <TowerSummary last={last} records={data.records} />;
  }
  music.play(`track:${run.status === 'drafting' ? 'laboratory' : towerCast.sceneMusic(run.current.scene)}`);
  if (run.status === 'drafting') return <TowerLab tower={tower} run={run} />;
  if (showsResults(run)) return <TowerResults tower={tower} run={run} />;
  return <TowerClimb tower={tower} run={run} />;
}

function TowerView(props: { data: TowerData }) {
  const tower = createTower(untrack(() => props.data));
  return (
    <>
      <Show when={tower.shown()} keyed>
        {(data) => <TowerScreen tower={tower} data={data} />}
      </Show>
      <TowerDialogs tower={tower} />
    </>
  );
}

function TowerLoader() {
  const navigate = useNavigate();
  const [view, setView] = createSignal<TowerLoad>({ phase: 'loading' });
  let alive = true;
  onCleanup(() => (alive = false));
  document.title = 'Torre · Token Clash';
  void towerMap.preloadTiles();
  api<TowerData>('/api/tower').then(
    (data) => {
      if (!alive) return;
      if (!data.run && !data.last) return void navigate(NEW_CLIMB_PATH, { replace: true });
      setView({ phase: 'ready', data });
    },
    (failure: Error) => alive && setView({ phase: 'failed', message: failure.message }),
  );
  const ready = createMemo(() => {
    const shown = view();
    return shown.phase === 'ready' ? shown.data : undefined;
  });
  const failure = createMemo(() => {
    const shown = view();
    return shown.phase === 'failed' ? shown.message : undefined;
  });
  return (
    <Show
      when={ready()}
      keyed
      fallback={
        <Show when={failure()} fallback={<LoadingScreen text={loadingTextFor(TOWER_PATH)} />}>
          {(message) => (
            <div class="card banner">
              <h2>No pude abrir la torre</h2>
              <p class="muted">{message()}</p>
            </div>
          )}
        </Show>
      }
    >
      {(data) => <TowerView data={data} />}
    </Show>
  );
}

export function TowerPage() {
  return (
    <SignedIn loadingText={loadingTextFor(TOWER_PATH)}>
      <TowerLoader />
    </SignedIn>
  );
}
