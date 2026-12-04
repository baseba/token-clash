import { For, Show } from 'solid-js';
import { Glyph } from '../../../ui/Glyph.tsx';
import { BallFrame } from '../../../roster/PartyRow.tsx';
import { Sprite } from '../../../mon/Sprite.tsx';
import { BATTLE_SIZE } from '../../../lib/battle.ts';
import { PARTY_LIMIT, type Growth, type TowerRun } from '../tower.ts';
import { itemURL } from './tower-rewards.ts';
import type { DialogSpec, Tower } from '../tower-store.ts';
import { monEditor } from './MonEditor.tsx';
import { ExpBar } from './TowerMonCard.tsx';
import { fallBackToRaw } from '../../../mon/sprites.ts';

export function ItemImg(props: { name: string }) {
  return <img class="tw-item" src={itemURL(props.name)} alt="" draggable="false" onError={(event) => fallBackToRaw(event.currentTarget)} />;
}

export function TeamRows(props: { tower: Tower; run: TowerRun; growth?: readonly Growth[] | null }) {
  return (
    <div class="tw-rows">
      <For each={props.run.party}>
        {(mon) => {
          const growth = () => props.growth?.find((entry) => entry.uid === mon.uid);
          const gained = () => {
            const found = growth();
            return found ? found.toLevel - found.fromLevel : 0;
          };
          const levelText = () => {
            const found = growth();
            return found && gained() ? `Nv ${found.fromLevel} → ${found.toLevel}` : `Nv ${mon.level}`;
          };
          return (
            <button type="button" class="tw-row" onClick={() => props.tower.openDialog(monEditor(props.tower, props.run, mon))}>
              <span>
                <Sprite mon={mon} />
              </span>
              <span class="tw-row-text">
                <b>
                  {mon.name} <small>{levelText()}</small>
                </b>
                <ExpBar mon={mon} />
              </span>
              <Show when={mon.item}>
                {(item) => (
                  <span class="tw-held" data-tip={`${item().name}: ${item().desc}`}>
                    <ItemImg name={`pokeapi:${item().key}`} />
                  </span>
                )}
              </Show>
              <Show when={growth()} fallback={<Glyph name="pencil" />}>
                <small class={mon.atCap ? 'tw-up cap' : 'tw-up'}>{mon.atCap ? 'Tope' : gained() ? `+${gained()}` : ''}</small>
              </Show>
            </button>
          );
        }}
      </For>
    </div>
  );
}

export const teamSheet = (tower: Tower, run: TowerRun): DialogSpec => ({
  title: 'Tu equipo',
  body: () => {
    const fresh = () => tower.shown().run ?? run;
    return (
      <>
        <TeamRows tower={tower} run={fresh()} />
        <p class="nb-note">{`En cada pelea eliges ${BATTLE_SIZE}. Toca uno para cambiar sus movimientos o su habilidad. Tope de nivel en este piso: ${fresh().cap}.`}</p>
      </>
    );
  },
});

export function TeamStrip(props: { tower: Tower; run: TowerRun }) {
  const slots = Array.from({ length: PARTY_LIMIT }, (_, slot) => slot);
  return (
    <button type="button" class="tw-strip" aria-label="Ver tu equipo" onClick={() => props.tower.openDialog(teamSheet(props.tower, props.run))}>
      <For each={slots}>
        {(slot) => (
          <span class="tw-strip-slot">
            <BallFrame mon={props.run.party[slot] ?? null} size="sm" />
            <Show when={props.run.party[slot]} fallback={<small> </small>}>
              {(mon) => <small class={mon().atCap ? 'cap' : undefined}>{`Nv ${mon().level}`}</small>}
            </Show>
          </span>
        )}
      </For>
    </button>
  );
}
