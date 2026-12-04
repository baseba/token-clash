import { createSignal, flush, For, onSettled, Show, untrack } from 'solid-js';
import { Glyph } from '../../ui/Glyph.tsx';
import { BallFrame } from '../../roster/PartyRow.tsx';
import { SayBox } from '../../ui/SayBox.tsx';
import { Sprite } from '../../mon/Sprite.tsx';
import { TypeChips } from '../../mon/TypeChips.tsx';
import { reducedMotion, wait } from '../../lib/motion.ts';
import { toast } from '../../state/toast.ts';
import { isDesk, playerOverworld, PROFESSOR, PROFESSOR_LINES, rememberEntry, setEntrance, takeEntrance, twistOf, type Offer, type TowerRun } from './tower.ts';
import { drawMap } from './tower-map.ts';
import type { Tower } from './tower-store.ts';
import { abandonDialog, TwistChip } from './TowerTop.tsx';
import { PartyCell, prepInfoDialog } from './team/TowerMonCard.tsx';

type LabStage = 'intro' | 'picking' | 'going';

export function TowerLab(props: { tower: Tower; run: TowerRun }) {
  const run = untrack(() => props.run);
  const tower = untrack(() => props.tower);
  const twist = twistOf(run);
  const [picked, setPicked] = createSignal<string[]>([]);
  const [stage, setStage] = createSignal<LabStage>(isDesk() ? 'picking' : 'intro');
  let pick!: HTMLDivElement;
  const cast = drawMap({
    stage: 'lab',
    scene: 'lab',
    seed: run.id,
    hero: playerOverworld(),
    foe: PROFESSOR.key,
    label: `Laboratorio del ${PROFESSOR.name}`,
    place: { name: 'Laboratorio', detail: PROFESSOR.name },
    entrance: takeEntrance() ?? 'walk',
  });
  tower.setCast(cast);
  const offerOf = (id: string | undefined) => run.offers.find((offer) => offer.id === id);
  const toggle = (offer: Offer) => {
    const chosen = picked();
    if (chosen.includes(offer.id)) return setPicked(chosen.filter((id) => id !== offer.id));
    if (chosen.length >= run.starters) return toast(`Ya elegiste ${run.starters}: toca uno para quitarlo.`);
    setPicked([...chosen, offer.id]);
  };
  const sheet = (offer: Offer) => {
    const chosen = picked();
    const order = chosen.indexOf(offer.id);
    tower.openDialog(
      prepInfoDialog(run, offer.mon, {
        line: offer.line,
        action: (close) => {
          const choose = () => {
            toggle(offer);
            close();
          };
          if (order >= 0)
            return (
              <button type="button" class="btn" onClick={choose}>
                {`Quitar del equipo (${order + 1}º)`}
              </button>
            );
          if (chosen.length >= run.starters)
            return (
              <button type="button" class="btn" disabled>
                {`Ya elegiste ${run.starters}: quita uno primero`}
              </button>
            );
          return (
            <button type="button" class="btn primary" onClick={choose}>
              {`Elegir · ${chosen.length + 1}º de ${run.starters}`}
            </button>
          );
        },
      }),
    );
  };
  const toPick = () => {
    if (untrack(stage) !== 'intro') return;
    setStage('picking');
    if (isDesk()) return;
    flush();
    pick.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  const go = async (button: HTMLButtonElement) => {
    button.disabled = true;
    if (!reducedMotion()) {
      setStage('going');
      await wait(1100);
      if (!tower.alive()) return;
      await cast.leave();
      if (!tower.alive()) return;
    }
    for (const map of ['fork', 'floor']) rememberEntry(run.id, `1:${map}`, cast.ways.upTo);
    setEntrance('fromBelow');
    if (!(await tower.call(button, '/api/tower/draft', { body: { offers: picked() } }))) {
      setEntrance(null);
      setStage('picking');
    }
  };
  onSettled(() => {
    if (!reducedMotion()) void cast.arrive().then(() => (tower.alive() ? cast.approach() : undefined));
  });
  const greeting = twist ? `${PROFESSOR_LINES.hello} ${PROFESSOR_LINES.twist} «${twist.name}». ${twist.text}` : PROFESSOR_LINES.hello;
  const missing = () => run.starters - picked().length;
  const slots = Array.from({ length: run.starters }, (_, slot) => slot);
  const goButton = (className: string) => (
    <button class={className} disabled={missing() !== 0 || stage() === 'going'} onClick={(event) => void go(event.currentTarget)}>
      {missing() === 0 ? '¡Vamos!' : `Elige ${missing()} más`}
    </button>
  );
  return (
    <section class={`tw-page${stage() === 'picking' ? ' picking' : ''}`}>
      <div class="tw-top">
        <span class="tw-floor-pill">
          <Glyph name="flag" />
          Laboratorio
        </span>
        <TwistChip tower={tower} run={run} />
      </div>
      {cast.el}
      <Show when={stage() === 'going'} fallback={<SayBox speaker={PROFESSOR.name} text={greeting} class={stage() === 'picking' ? 'tw-talk-done' : undefined} onClick={toPick} />}>
        <SayBox speaker={PROFESSOR.name} text={PROFESSOR_LINES.picked} />
      </Show>
      <Show when={stage() === 'intro'}>
        <p class="tw-tap-hint" onClick={toPick}>
          Toca para seguir
        </p>
      </Show>
      <div ref={pick} class="card tw-main tw-pick" hidden={stage() === 'intro'}>
        <div class="tw-panel-head">
          <h2>{`Elige ${run.starters}`}</h2>
          <button class="btn ghost sm" onClick={() => tower.openDialog(abandonDialog(tower))}>
            Cancelar
          </button>
        </div>
        <p class="nb-note">Toca uno para ver su ficha y elegirlo. Empiezan en nivel 5 y evolucionan hacia la forma que criaste.</p>
        <Show when={twist}>
          {(rumor) => (
            <div class="tw-rumor" role="note">
              <span class="chip tw-rumor-chip">
                <Glyph name={rumor().icon} />
                {` Rumor: ${rumor().name}`}
              </span>
              <small>{rumor().text}</small>
            </div>
          )}
        </Show>
        <div class="party-row">
          <For each={run.offers}>
            {(offer) => <PartyCell mon={offer.mon} selected={picked().includes(offer.id)} order={picked().includes(offer.id) ? picked().indexOf(offer.id) + 1 : null} label={`Ver la ficha de ${offer.mon.name}`} onPick={() => sheet(offer)} />}
          </For>
        </div>
        <div class="tw-pick-bar">
          <div class="tw-chosen">
            <For each={Array.from({ length: run.starters }, (_, slot) => slot)}>
              {(slot) => {
                const offer = () => offerOf(picked()[slot]);
                const label = () => {
                  const chosen = offer();
                  return chosen ? `Quitar a ${chosen.mon.name}` : 'Espacio libre';
                };
                const remove = () => {
                  const chosen = offer();
                  if (chosen) toggle(chosen);
                };
                return (
                  <button type="button" class="tw-chosen-slot" disabled={!offer()} aria-label={label()} onClick={remove}>
                    <BallFrame mon={offer()?.mon ?? null} size="sm" />
                  </button>
                );
              }}
            </For>
          </div>
          {goButton('btn primary')}
        </div>
      </div>
      <div class="card tw-left tw-wide-only">
        <div class="tw-panel-head">
          <h2>Tu equipo</h2>
          <span class="party-count">{`${picked().length}/${run.starters}`}</span>
        </div>
        <div class="tw-rows">
          <For each={slots}>
            {(slot) => (
              <Show
                when={offerOf(picked()[slot])}
                keyed
                fallback={
                  <div class="tw-row tw-row-free">
                    <span class="tw-row-hole" />
                    <span class="tw-row-text">
                      <b>{`${slot + 1}º · Espacio libre`}</b>
                      <small>Elige uno de los que te ofrece el Profesor</small>
                    </span>
                  </div>
                }
              >
                {(offer) => (
                  <button type="button" class="tw-row" aria-label={`Quitar a ${offer.mon.name}`} onClick={() => toggle(offer)}>
                    <span>
                      <Sprite mon={offer.mon} />
                    </span>
                    <span class="tw-row-text">
                      <b>
                        {offer.mon.name} <small>{`Nv ${offer.mon.level}`}</small>
                      </b>
                      <TypeChips types={offer.mon.types} />
                    </span>
                    <small>Quitar</small>
                  </button>
                )}
              </Show>
            )}
          </For>
        </div>
        {goButton('btn primary block tw-cta')}
      </div>
    </section>
  );
}
