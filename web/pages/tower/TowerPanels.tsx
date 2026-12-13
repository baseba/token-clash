import { For, Show } from 'solid-js';
import { Glyph } from '../../ui/Glyph.tsx';
import { SayBox } from '../../ui/SayBox.tsx';
import { lineFor, PARTY_LIMIT, RECRUIT_LINE, recruitSkipKey, sessionFlag, stopLine, STOP_PEOPLE, toPlayer, type Offer, type TowerRun } from './tower.ts';
import type { Tower } from './tower-store.ts';
import { rewardDetail, RewardRow } from './team/RewardDetail.tsx';
import { PartyCell, prepInfoDialog } from './team/TowerMonCard.tsx';
import { confirmDialog } from './TowerDialog.tsx';

export const recruiting = (run: TowerRun): boolean => run.offers.length > 0 && !sessionFlag.get(recruitSkipKey(run));

function RecruitPanel(props: { tower: Tower; run: TowerRun }) {
  const join = (offer: Offer, button: HTMLButtonElement | null, release: string | null = null) => props.tower.call(button, '/api/tower/recruit', { body: { offer: offer.id, ...(release ? { release } : {}) } });
  const choose = (offer: Offer) => {
    const run = props.run;
    if (run.party.length < PARTY_LIMIT) {
      props.tower.openDialog(
        prepInfoDialog(run, offer.mon, {
          line: offer.line,
          action: (close) => (
            <button
              type="button"
              class="btn primary"
              onClick={async (event) => {
                if (await join(offer, event.currentTarget)) close();
              }}
            >
              <Glyph name="ball" />
              {` Sumar a ${offer.mon.name}`}
            </button>
          ),
        }),
      );
      return;
    }
    props.tower.openDialog({
      title: 'Tu equipo está lleno',
      body: (close) => (
        <>
          <p>{`¿A quién dejas ir para sumar a ${offer.mon.name}?`}</p>
          <div class="party-row">
            <For each={run.party}>
              {(mon) => (
                <PartyCell
                  mon={mon}
                  onPick={async () => {
                    if (await join(offer, null, mon.uid)) close();
                  }}
                />
              )}
            </For>
          </div>
        </>
      ),
    });
  };
  const guide = () => props.run.offers[0].guide;
  return (
    <div class="tw-recruit">
      <Show when={guide().key === 'den'} fallback={<SayBox speaker={guide().title} text={guide().line || RECRUIT_LINE} mini={guide().key} />}>
        <SayBox speaker={STOP_PEOPLE.den.speaker} text={toPlayer(lineFor(STOP_PEOPLE.den.lines, `${props.run.id}:${props.run.floor}`))} />
      </Show>
      <div class="party-row">
        <For each={props.run.offers}>{(offer) => <PartyCell mon={offer.mon} label={`Ver la ficha de ${offer.mon.name}`} onPick={() => choose(offer)} />}</For>
      </div>
      <button
        class="btn block"
        onClick={() => {
          sessionFlag.set(recruitSkipKey(props.run));
          props.tower.render();
        }}
      >
        Ahora no
      </button>
      <button
        class="btn ghost block"
        onClick={(event) => {
          const button = event.currentTarget;
          props.tower.openDialog(
            confirmDialog({
              title: '¿Otro premio en su lugar?',
              text: 'No sumas a ninguno de estos Pokémon y a cambio eliges un premio más. No hay vuelta atrás.',
              stay: 'Volver a mirarlos',
              go: 'Elegir otro premio',
              onGo: () => void props.tower.call(button, '/api/tower/decline-recruits'),
            }),
          );
        }}
      >
        Otro premio en su lugar
      </button>
    </div>
  );
}

export function RestPanel(props: { tower: Tower; run: TowerRun }) {
  const choosingReward = () => props.run.picks > 0 && props.run.rewards.length > 0;
  return (
    <Show
      when={choosingReward()}
      fallback={
        <Show
          when={recruiting(props.run)}
          fallback={
            <div class="tw-panel">
              <h2>Listo para subir</h2>
              <p class="nb-note">Tu equipo se recuperó. Toca tu equipo para cambiar movimientos o habilidades antes de seguir.</p>
            </div>
          }
        >
          <RecruitPanel tower={props.tower} run={props.run} />
        </Show>
      }
    >
      <div class="tw-panel">
        <Show when={stopLine(props.run)}>{(line) => <SayBox speaker={line().speaker} text={line().text} />}</Show>
        <div class="tw-panel-head">
          <h2>{props.run.picks > 1 ? `Elige ${props.run.picks} premios` : 'Elige un premio'}</h2>
          <Show when={props.run.rerolls}>
            <button type="button" class="chip tw-reroll" onClick={(event) => void props.tower.call(event.currentTarget, '/api/tower/reroll')}>
              <Glyph name="dice" />
              {` Sortear · ${props.run.rerolls}`}
            </button>
          </Show>
        </div>
        <div class="tw-choices">
          <For each={props.run.rewards}>{(reward) => <RewardRow run={props.run} reward={reward} onPick={() => props.tower.openDialog(rewardDetail(props.tower, props.run, reward))} />}</For>
        </div>
      </div>
    </Show>
  );
}
