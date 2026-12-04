import { createEffect, createSignal, For, Match, onCleanup, Show, Switch, untrack } from 'solid-js';
import { Glyph } from '../../components/Glyph.tsx';
import { SayBox } from '../../components/SayBox.tsx';
import { Sprite } from '../../components/Sprite.tsx';
import { STAT_ROWS } from '../../details/format.ts';
import type { MoveView } from '../../lib/mon.ts';
import { reducedMotion, wait } from '../../lib/motion.ts';
import { pointsText } from '../stats/stats.ts';
import { PARTY_LIMIT, resultKey, sessionFlag, takeEntrance, type Growth, type TowerRun } from './tower.ts';
import { floorCast } from './tower-map.ts';
import type { Tower } from './tower-store.ts';
import { ForgetPicker } from './ForgetPicker.tsx';
import { TeamRows } from './TowerTeam.tsx';
import { TowerFloors } from './TowerTop.tsx';

const EVOLVE_MS = 2600;
const MOVE_SLOTS = 4;

export type ResultStep = { kind: 'summary' } | { kind: 'levelUp'; growth: Growth } | { kind: 'learn'; growth: Growth; move: MoveView } | { kind: 'evolve'; growth: Growth };

export function resultSteps(run: TowerRun): ResultStep[] {
  const result = run.lastResult;
  if (!result) return [];
  const steps: ResultStep[] = result.rival || result.growth.length ? [{ kind: 'summary' }] : [];
  for (const growth of result.growth.filter((entry) => entry.toLevel > entry.fromLevel)) {
    if (!run.party.some((member) => member.uid === growth.uid)) continue;
    steps.push({ kind: 'levelUp', growth });
    for (const move of growth.learned) steps.push({ kind: 'learn', growth, move });
    if (growth.toSpecies !== growth.fromSpecies) steps.push({ kind: 'evolve', growth });
  }
  return steps;
}

const learner = (step: ResultStep, latest: TowerRun | null) => (step.kind === 'learn' ? latest?.party.find((member) => member.uid === step.growth.uid) : undefined);

const shows = (step: ResultStep, latest: TowerRun | null): boolean => {
  if (step.kind !== 'learn') return true;
  const current = learner(step, latest);
  return Boolean(current) && !current!.equipped.includes(step.move.key ?? '') && current!.equipped.length >= MOVE_SLOTS;
};

export const nextShownStep = (steps: readonly ResultStep[], from: number, latest: TowerRun | null): number => {
  let at = from;
  while (at < steps.length && !shows(steps[at], latest)) at += 1;
  return at;
};

function Summary(props: { tower: Tower; run: TowerRun }) {
  const result = () => props.run.lastResult!;
  const lastLog = () => props.run.log?.at(-1);
  return (
    <div class="tw-step-screen">
      <Show when={result().rival}>{(rival) => <SayBox speaker={`${rival().title} ${rival().name}`} text={rival().lose} mini={rival().key} />}</Show>
      <div class="card">
        <div class="tw-panel-head">
          <h2>{`Piso ${result().floor} superado`}</h2>
          <Show when={lastLog()?.floor === result().floor ? lastLog() : null}>
            {(entry) => (
              <span class="chip">
                <Glyph name="trophy" />
                {` +${pointsText(entry().points)}`}
              </span>
            )}
          </Show>
        </div>
        <TeamRows tower={props.tower} run={props.run} growth={result().growth} />
      </div>
    </div>
  );
}

function LevelUp(props: { growth: Growth }) {
  return (
    <div class="tw-step-screen">
      <div class="card tw-levelup">
        <span>
          <Sprite mon={{ sprite: props.growth.fromSprite, shiny: false, rarity: 'common' }} />
        </span>
        <b>{`¡${props.growth.fromName} subió al nivel ${props.growth.toLevel}!`}</b>
        <div class="tw-stat-table">
          <For each={STAT_ROWS}>
            {([label, stat]) => (
              <>
                <span>{label}</span>
                <span>{props.growth.statsAfter[stat]}</span>
                <span class="tw-up">{props.growth.statsAfter[stat] > props.growth.statsBefore[stat] ? `+${props.growth.statsAfter[stat] - props.growth.statsBefore[stat]}` : ''}</span>
              </>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}

function Learn(props: { tower: Tower; step: Extract<ResultStep, { kind: 'learn' }>; next: () => void }) {
  const current = untrack(() => learner(props.step, props.tower.latest().run)!);
  const move = untrack(() => props.step.move);
  return (
    <div class="tw-step-screen">
      <SayBox speaker={current.name} text={`¡Quiere aprender ${move.name}! Pero ya lleva cuatro movimientos.`} />
      <ForgetPicker
        mon={current}
        move={move}
        actions={{
          skipLabel: 'No aprenderlo',
          onSkip: () => props.next(),
          onForget: async (button, known) => {
            const moves = current.equipped.map((key) => (key === known.key ? move.key : key));
            if (await props.tower.call(button, `/api/tower/party/${encodeURIComponent(current.uid)}`, { method: 'PUT', body: { moves }, render: false })) props.next();
          },
        }}
      />
    </div>
  );
}

type EvolveState = 'evolving' | 'stopped' | 'evolved';

function Evolve(props: { tower: Tower; growth: Growth }) {
  const growth = untrack(() => props.growth);
  const [state, setState] = createSignal<EvolveState>('evolving');
  const [glowing, setGlowing] = createSignal(false);
  let alive = true;
  onCleanup(() => (alive = false));
  createEffect(
    () => undefined,
    () => {
      void (async () => {
        if (!reducedMotion()) {
          setGlowing(true);
          await wait(EVOLVE_MS);
        }
        if (!alive || untrack(state) !== 'evolving') return;
        setGlowing(false);
        setState('evolved');
      })();
    },
  );
  const stop = async (button: HTMLButtonElement) => {
    if (!(await props.tower.call(button, `/api/tower/party/${encodeURIComponent(growth.uid)}/hold`, { render: false }))) return;
    if (!alive || state() !== 'evolving') return;
    setGlowing(false);
    setState('stopped');
  };
  const say = () => {
    if (state() === 'stopped') return `${growth.fromName} dejó de evolucionar. Lo intentará en su próximo nivel.`;
    if (state() === 'evolved') return `¡Felicidades! ¡Tu ${growth.fromName} evolucionó en ${growth.toName}!`;
    return `¿Eh? ¡${growth.fromName} está evolucionando!`;
  };
  return (
    <div class="tw-step-screen tw-evolving">
      <div class={`tw-evo-stage${glowing() ? ' glowing' : ''}`}>
        <Sprite mon={{ sprite: state() === 'evolved' ? growth.toSprite : growth.fromSprite, shiny: false, rarity: 'common' }} />
      </div>
      <Show when={say()} keyed>
        {(text) => <SayBox speaker="" text={text} />}
      </Show>
      <Show when={state() === 'evolving'}>
        <button class="btn block" onClick={(event) => void stop(event.currentTarget)}>
          Detener
        </button>
      </Show>
    </div>
  );
}

export function TowerResults(props: { tower: Tower; run: TowerRun }) {
  const tower = untrack(() => props.tower);
  const run = untrack(() => props.run);
  const steps = resultSteps(run);
  const cast = floorCast(run, takeEntrance(), tower.cast());
  tower.setCast(cast);
  const [at, setAt] = createSignal(nextShownStep(steps, 0, run));
  const advance = () => {
    const next = nextShownStep(steps, at() + 1, tower.latest().run);
    if (next >= steps.length) {
      sessionFlag.set(resultKey(run));
      tower.render();
      return;
    }
    tower.swap(() => setAt(next));
  };
  const step = () => steps[at()];
  const interactive = () => step()?.kind === 'learn';
  return (
    <section
      class="tw-narrow tw-steps"
      onClick={(event) => {
        if (interactive() || (event.target as Element).closest('button')) return;
        advance();
      }}
    >
      {cast.el}
      <Show when={step()} keyed>
        {(shown) => (
          <Switch>
            <Match when={shown.kind === 'summary'}>
              <Summary tower={tower} run={run} />
            </Match>
            <Match when={shown.kind === 'levelUp' && shown}>{(levelUp) => <LevelUp growth={levelUp().growth} />}</Match>
            <Match when={shown.kind === 'learn' && shown}>{(learn) => <Learn tower={tower} step={learn()} next={advance} />}</Match>
            <Match when={shown.kind === 'evolve' && shown}>{(evolve) => <Evolve tower={tower} growth={evolve().growth} />}</Match>
          </Switch>
        )}
      </Show>
      <Show when={!interactive()}>
        <p class="tw-tap-hint">Toca para seguir</p>
      </Show>
      <div class="card tw-left tw-wide-only">
        <div class="tw-panel-head">
          <h2>Tu equipo</h2>
          <span class="party-count">{`${run.party.length}/${PARTY_LIMIT}`}</span>
        </div>
        <TeamRows tower={tower} run={run} growth={run.lastResult?.growth} />
      </div>
      <div class="card tw-right tw-wide-only">
        <h2>La torre</h2>
        <TowerFloors run={run} ahead={5} />
      </div>
    </section>
  );
}
