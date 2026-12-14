import { createSignal, For, Match, Show, Switch, untrack } from 'solid-js';
import { Dynamic } from '@solidjs/web';
import { Glyph } from '../../../ui/Glyph.tsx';
import { Sprite } from '../../../mon/Sprite.tsx';
import { STAT_NAME, STAT_ROWS } from '../../../details/format.ts';
import type { NatureInfo, StatKey } from '../../../api/mon.ts';
import type { Reward, TowerMon, TowerMove, TowerRun } from '../tower.ts';
import { EGG_REWARDS, MOVE_REWARDS, PARTY_CTA, PARTY_REWARDS, REWARD_INFO, REWARD_VERB, rewardSummary, STAT_CHOICE_REWARDS, TIER_LABEL } from './tower-rewards.ts';
import { suggestedSwap } from './tower-moves.ts';
import type { DialogSpec, Tower } from '../tower-store.ts';
import { ForgetPicker } from './ForgetPicker.tsx';
import { InfoStats, MoveBlock } from './TowerMonCard.tsx';
import { ItemImg } from './TowerTeam.tsx';

type Send = (button: HTMLButtonElement | null, choice: Record<string, string>) => Promise<void>;

export function RewardRow(props: { run: TowerRun; reward: Reward; pick?: boolean; onPick?: () => void }) {
  const info = () => REWARD_INFO[props.reward.kind];
  return (
    <Dynamic component={props.onPick ? 'button' : 'div'} type={props.onPick ? 'button' : undefined} class={`tw-reward${props.pick ? ' pick' : ''}`} onClick={props.onPick}>
      <ItemImg name={info().icon(props.reward)} />
      <div>
        <span class={`tw-tier tier-${props.reward.tier}`}>{TIER_LABEL[props.reward.tier]}</span>
        <b>{info().name(props.reward)}</b>
        <small>{rewardSummary(props.run, props.reward)}</small>
      </div>
    </Dynamic>
  );
}

const natureFactor = (nature: NatureInfo | null | undefined, stat: StatKey): number => (nature?.up === stat ? 1.1 : nature?.down === stat ? 0.9 : 1);

function MintStep(props: { run: TowerRun; mon: TowerMon; send: Send }) {
  const mon = untrack(() => props.mon);
  const [nature, setNature] = createSignal<NatureInfo | null>(null);
  const tag = () => {
    const picked = nature();
    return picked ? `${mon.natureInfo?.name ?? '—'} → ${picked.name}` : (mon.natureInfo?.name ?? '');
  };
  const useLabel = () => {
    const picked = nature();
    return picked ? `Usar Menta ${picked.name}` : 'Elige una naturaleza';
  };
  const use = (button: HTMLButtonElement) => {
    const picked = nature();
    if (picked) void props.send(button, { uid: mon.uid, nature: picked.key });
  };
  const after = () => {
    const picked = nature();
    if (!picked) return null;
    const stats = Object.fromEntries(STAT_ROWS.map(([, stat]) => [stat, stat === 'hp' ? mon.stats.hp : Math.floor((mon.stats[stat] / natureFactor(mon.natureInfo, stat)) * natureFactor(picked, stat))]));
    return { natureInfo: picked, stats };
  };
  return (
    <>
      <div class="info-card tw-info-card">
        <div class="stats-head">
          <h3>Así quedan sus stats</h3>
          <span class="nature-tag">{tag()}</span>
        </div>
        <div>
          <InfoStats mon={mon} after={after()} />
        </div>
      </div>
      <div class="tw-natures">
        <For each={props.run.natures.filter((option) => option.key !== mon.natureInfo?.key)}>
          {(option) => (
            <button type="button" class={`chip${option.key === nature()?.key ? ' ab-on' : ''}`} data-tip={option.up && option.down ? `+${STAT_NAME[option.up]} −${STAT_NAME[option.down]}` : 'neutra'} onClick={() => setNature(option)}>
              {option.name}
            </button>
          )}
        </For>
      </div>
      <button class="btn primary block" disabled={!nature()} onClick={(event) => use(event.currentTarget)}>
        {useLabel()}
      </button>
    </>
  );
}

function AbilityStep(props: { reward: Reward; mon: TowerMon; send: Send }) {
  return (
    <div class="tw-ability-list">
      <For each={props.mon.locked[props.reward.kind as 'capsule' | 'patch']}>
        {(option) => (
          <button type="button" class="tw-ability" onClick={(event) => void props.send(event.currentTarget, { uid: props.mon.uid, ability: option.key })}>
            <b>
              {option.name}
              {option.hidden ? ' · oculta' : ''}
            </b>
            <small class="muted">{option.desc}</small>
          </button>
        )}
      </For>
    </div>
  );
}

type DetailStep = { kind: 'choose' } | { kind: 'mint' | 'ability'; mon: TowerMon } | { kind: 'forget'; mon: TowerMon; move: TowerMove };

const EvolutionPreview = (props: { mon: TowerMon; sprite: string }) => (
  <div class="tw-evo-line">
    <span>
      <Sprite mon={props.mon} />
    </span>
    <Glyph name="arrow" />
    <span>
      <Sprite mon={{ sprite: props.sprite, shiny: false, rarity: 'common', gender: props.mon.gender }} />
    </span>
  </div>
);

function RewardChooser(props: { run: TowerRun; reward: Reward; send: Send; onEffect: (mon: TowerMon, stat: string | null) => void }) {
  const run = untrack(() => props.run);
  const reward = untrack(() => props.reward);
  const info = REWARD_INFO[reward.kind];
  const partyWide = PARTY_REWARDS.includes(reward.kind);
  const teaches = MOVE_REWARDS.includes(reward.kind);
  const choosesStat = STAT_CHOICE_REWARDS.includes(reward.kind);
  const [stat, setStat] = createSignal<string | null>(choosesStat ? (reward.stat ?? null) : null);
  const judgement = () => {
    const picked = stat();
    return (picked && reward.byStat?.[picked]) || reward;
  };
  const chosenReward = (): Reward => {
    const picked = stat();
    return picked ? { ...reward, ...judgement(), stat: picked } : reward;
  };
  const fits = () => run.party.filter((mon) => judgement().fits.includes(mon.uid));
  const [picked, setTarget] = createSignal<TowerMon | null>(null);
  const target = () => {
    const mon = picked();
    if (mon && judgement().fits.includes(mon.uid)) return mon;
    const fitting = fits();
    return fitting.length === 1 ? fitting[0] : null;
  };
  const statChoice = (): Record<string, string> => {
    const picked = stat();
    return picked ? { stat: picked } : {};
  };
  const statsAfter = () => {
    const mon = target();
    const stats = mon && judgement().statsAfter?.[mon.uid];
    return mon && stats ? { mon, stats, natureInfo: run.natures.find((option) => option.key === reward.natures?.[mon.uid]) ?? mon.natureInfo } : null;
  };
  const effect = () => {
    const mon = target();
    if (mon) props.onEffect(mon, stat());
  };
  const effectLabel = () => {
    const mon = target();
    return mon ? `${REWARD_VERB[reward.kind]} ${mon.name}` : 'Elige a quién';
  };
  const evolution = () => {
    const mon = target();
    const next = reward.kind === 'linkingCord' ? mon?.cord : reward.kind === 'stone' ? mon?.stone : null;
    return mon && next ? { mon, sprite: next.sprite } : null;
  };
  return (
    <>
      <RewardRow run={run} reward={chosenReward()} pick />
      <p class="small">{info.text(chosenReward())}</p>
      <Show when={reward.moveInfo}>{(move) => <MoveBlock move={move()} />}</Show>
      <Show when={choosesStat}>
        <span class="nb-label">Stat</span>
        <div class="tw-natures">
          <For each={STAT_ROWS}>
            {([label, key]) => (
              <button type="button" class={`chip${key === stat() ? ' ab-on' : ''}`} onClick={() => setStat(key)}>
                {label}
              </button>
            )}
          </For>
        </div>
      </Show>
      <Show when={statsAfter()}>
        {(shown) => (
          <div class="info-card tw-info-card">
            <div class="stats-head">
              <h3>{`Así quedan los stats de ${shown().mon.name}`}</h3>
            </div>
            <InfoStats mon={shown().mon} after={{ stats: shown().stats, natureInfo: shown().natureInfo }} />
          </div>
        )}
      </Show>
      <Show when={evolution()}>{(shown) => <EvolutionPreview mon={shown().mon} sprite={shown().sprite} />}</Show>
      <Show when={!EGG_REWARDS.includes(reward.kind)}>
        <span class="nb-label">{teaches ? 'La aprenden todos estos: elige quién la equipa ya' : partyWide ? 'A quiénes les sirve' : 'A quién le sirve'}</span>
        <div class="tw-fits">
          <For each={run.party}>
            {(mon) => {
              const fit = () => judgement().fits.includes(mon.uid);
              const swap = () => (fit() && teaches && mon.equipped.length >= 4 ? suggestedSwap(mon) : null);
              const note = () => {
                const replaced = swap();
                return replaced ? `Reemplaza a ${replaced.name}` : (judgement().reasons?.[mon.uid] ?? '');
              };
              return (
                <button type="button" class={`tw-fit${fit() ? '' : ' no'}${mon === target() ? ' picked' : ''}`} disabled={!fit() || partyWide} onClick={() => setTarget(mon)}>
                  <span>
                    <Sprite mon={mon} />
                  </span>
                  <b>{mon.name}</b>
                  <small>{note()}</small>
                </button>
              );
            }}
          </For>
        </div>
      </Show>
      <Show
        when={partyWide}
        fallback={
          <button class="btn primary block" disabled={!target()} onClick={effect}>
            {effectLabel()}
          </button>
        }
      >
        <button class="btn primary block" onClick={(event) => void props.send(event.currentTarget, { uid: run.party[0].uid, ...statChoice() })}>
          {PARTY_CTA[reward.kind]}
        </button>
      </Show>
    </>
  );
}

function RewardBody(props: { tower: Tower; run: TowerRun; reward: Reward; close: () => void }) {
  const run = untrack(() => props.run);
  const reward = untrack(() => props.reward);
  const [step, setStep] = createSignal<DetailStep>({ kind: 'choose' });
  const send: Send = async (button, choice) => {
    if (await props.tower.call(button, '/api/tower/reward', { body: { reward: reward.id, ...choice } })) props.close();
  };
  const effect = (mon: TowerMon, stat: string | null) => {
    if (stat) void send(null, { uid: mon.uid, stat });
    else if (reward.kind === 'mint') setStep({ kind: 'mint', mon });
    else if (reward.kind === 'capsule' || reward.kind === 'patch') setStep({ kind: 'ability', mon });
    else if (MOVE_REWARDS.includes(reward.kind) && mon.equipped.length >= 4 && reward.moveInfo) setStep({ kind: 'forget', mon, move: reward.moveInfo });
    else void send(null, { uid: mon.uid });
  };
  const chosen = () => {
    const shown = step();
    return shown.kind === 'choose' ? null : shown;
  };
  return (
    <div class="tw-reward-body">
      <Show when={chosen()} keyed fallback={<RewardChooser run={run} reward={reward} send={send} onEffect={effect} />}>
        {(shown) => (
          <Switch>
            <Match when={shown.kind === 'mint'}>
              <h3>{`Menta para ${shown.mon.name}`}</h3>
              <MintStep run={run} mon={shown.mon} send={send} />
            </Match>
            <Match when={shown.kind === 'ability'}>
              <h3>{`Habilidad para ${shown.mon.name}`}</h3>
              <AbilityStep reward={reward} mon={shown.mon} send={send} />
            </Match>
            <Match when={shown.kind === 'forget' && shown}>
              {(forget) => (
                <>
                  <RewardRow run={run} reward={reward} pick />
                  <ForgetPicker
                    mon={forget().mon}
                    move={forget().move}
                    actions={{
                      skipLabel: 'Solo aprenderlo',
                      onSkip: (button) => void send(button, { uid: forget().mon.uid }),
                      onForget: (button, known) => void send(button, { uid: forget().mon.uid, replace: known.key }),
                    }}
                  />
                </>
              )}
            </Match>
          </Switch>
        )}
      </Show>
    </div>
  );
}

export const rewardDetail = (tower: Tower, run: TowerRun, reward: Reward): DialogSpec => ({
  title: REWARD_INFO[reward.kind].name(reward),
  body: (close) => <RewardBody tower={tower} run={run} reward={reward} close={close} />,
});
