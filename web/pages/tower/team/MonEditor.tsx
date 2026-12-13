import { createSignal, For, Show } from 'solid-js';
import { AbilityChip } from '../../../mon/AbilityChip.tsx';
import { Glyph } from '../../../ui/Glyph.tsx';
import { MoveDetails } from '../../../details/MoveDetails.tsx';
import { toast } from '../../../state/toast.ts';
import type { TowerMon, TowerMove, TowerRun } from '../tower.ts';
import type { DialogSpec, Tower } from '../tower-store.ts';
import { TowerInfoCard } from './TowerMonCard.tsx';

const MOVE_SLOTS = 4;

function MonEditorBody(props: { tower: Tower; run: TowerRun; mon: TowerMon; close: () => void }) {
  const mon = props.mon;
  const [equipped, setEquipped] = createSignal([...mon.equipped]);
  const [ability, setAbility] = createSignal(mon.ability);
  const learnedNow = new Set((props.run.lastResult?.growth ?? []).filter((growth) => growth.uid === mon.uid).flatMap((growth) => growth.learned.map((move) => move.key)));
  const toggle = (move: TowerMove, inUse: boolean) => {
    const carried = equipped();
    if (inUse) {
      if (carried.length <= 1) return toast('Lleva al menos 1 movimiento');
      setEquipped(carried.filter((key) => key !== move.key));
      return;
    }
    if (carried.length >= MOVE_SLOTS) return toast('Ya lleva 4: quita uno de arriba primero');
    setEquipped([...carried, move.key]);
  };
  const moveItem = (move: TowerMove, inUse: boolean) => (
    <li class={`tw-move-pick${learnedNow.has(move.key) ? ' mv-new' : ''}`} role="button" tabindex="0" aria-label={inUse ? `Dejar de llevar ${move.name}` : `Llevar ${move.name}`} onClick={() => toggle(move, inUse)}>
      <MoveDetails move={move} />
      <span class="tw-move-action">{inUse ? 'Quitar' : 'Llevar'}</span>
    </li>
  );
  const carried = () => equipped().flatMap((key) => mon.known.find((move) => move.key === key) ?? []);
  const rest = () => mon.known.filter((move) => !equipped().includes(move.key));
  const info = () => mon.abilities.find((option) => option.key === ability()) ?? mon.abilityInfo;
  const save = async (button: HTMLButtonElement) => {
    const same = equipped().join() === mon.equipped.join() && ability() === mon.ability;
    if (same || (await props.tower.call(button, `/api/tower/party/${encodeURIComponent(mon.uid)}`, { method: 'PUT', body: { moves: equipped(), ...(ability() ? { ability: ability() } : {}) } }))) props.close();
  };
  const toggleEvolution = async (button: HTMLButtonElement) => {
    if (await props.tower.call(button, `/api/tower/party/${encodeURIComponent(mon.uid)}/hold`, { method: mon.evolutionHeld ? 'DELETE' : 'POST' })) props.close();
  };
  const release = async (button: HTMLButtonElement) => {
    if (!window.confirm(`¿Dejar ir a ${mon.name} para siempre?`)) return;
    if (await props.tower.call(button, `/api/tower/party/${encodeURIComponent(mon.uid)}`, { method: 'DELETE' })) props.close();
  };
  return (
    <>
      <TowerInfoCard
        mon={mon}
        cap={props.run.cap}
        moves={false}
        ability={false}
        extra={
          <>
            <section>
              <h3>Habilidad</h3>
              <div>
                <p>
                  <AbilityChip info={info()} />
                </p>
                <p class="small">{info()?.desc ?? ''}</p>
                <div class="tw-ab-choices">
                  <For each={mon.abilityOptions}>
                    {(option) => {
                      const unlocked = mon.abilities.some((owned) => owned.key === option.key);
                      return (
                        <button
                          type="button"
                          class={`chip ${option.key === ability() ? 'ab-on' : unlocked ? '' : 'ab-off'}`}
                          disabled={!unlocked}
                          data-tip={unlocked ? option.desc : option.hidden ? 'Se abre con un Parche Habilidad' : 'Se abre con una Cápsula Habilidad'}
                          onClick={() => setAbility(option.key)}
                        >
                          {option.name}
                          {option.hidden ? ' · oculta' : ''}
                          <Show when={!unlocked}>
                            {' '}
                            <Glyph name="lock" />
                          </Show>
                        </button>
                      );
                    }}
                  </For>
                </div>
              </div>
            </section>
            <Show when={mon.evolvesInto}>
              {(next) => (
                <section>
                  <h3>Evolución</h3>
                  <div>
                    <p class="small">{mon.evolutionHeld ? `No evolucionará en ${next().name} mientras no lo dejes.` : `Evoluciona en ${next().name}. Puedes dejarlo como está para siempre, por ejemplo para que aproveche el Mineral Evolutivo.`}</p>
                    <button type="button" class="btn sm" onClick={(event) => void toggleEvolution(event.currentTarget)}>
                      {mon.evolutionHeld ? 'Dejar que evolucione' : 'No evolucionar'}
                    </button>
                  </div>
                </section>
              )}
            </Show>
            <section>
              <h3>Lleva a la pelea</h3>
              <ul class="info-moves">
                <For each={carried()}>{(move) => moveItem(move, true)}</For>
              </ul>
            </section>
            <section>
              <h3>También sabe</h3>
              <ul class="info-moves">
                <Show when={rest().length} fallback={<li class="muted">Aún no sabe otros.</li>}>
                  <For each={rest()}>{(move) => moveItem(move, false)}</For>
                </Show>
              </ul>
            </section>
          </>
        }
      />
      <button class="btn primary block" onClick={(event) => void save(event.currentTarget)}>
        Listo
      </button>
      <Show when={props.run.party.length > 1}>
        <button class="btn ghost danger sm" onClick={(event) => void release(event.currentTarget)}>
          Dejar ir
        </button>
      </Show>
    </>
  );
}

export const monEditor = (tower: Tower, run: TowerRun, mon: TowerMon): DialogSpec => ({
  body: (close) => <MonEditorBody tower={tower} run={run} mon={mon} close={close} />,
});
