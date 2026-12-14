import { createSignal, flush, For, onCleanup, Show } from 'solid-js';
import { api } from '../../api/client.ts';
import { Glyph } from '../../ui/Glyph.tsx';
import { tokensM } from '../../lib/format.ts';
import { creature } from '../../served.ts';
import { music } from '../../state/audio.ts';
import { me, setMe } from '../../auth/session.ts';
import { toast } from '../../state/toast.ts';
import { startDrag } from './drag.ts';
import { DuplicateCard, HistoryRow, NoDuplicates, ShredConfirm } from './RecycleCards.tsx';
import { createScheduler, easeOutCubic, SHOWN_HISTORY, SHRED_CRY_MS, SHRED_CUES_MS, SHRED_SOUNDS, type DuplicateMon, type Recycling } from './recycling.ts';
import { dropCoins, feedShredder, type ShredderParts } from './shred.ts';

const COUNT_MS = 900;
const preloadCries = music.preload as (assets: { sprites: string[] }) => void;
const SCROLL_BEFORE_SHRED_MS = 350;

interface Asked {
  mon: DuplicateMon;
  card: HTMLElement;
}

export function Recycler(props: { recycling: Recycling }) {
  const [recycling, setRecycling] = createSignal(props.recycling);
  let balanceShown = props.recycling.balance;
  const [balance, setBalance] = createSignal(balanceShown);
  const [asked, setAsked] = createSignal<Asked | null>(null);
  const schedule = createScheduler();
  const coarse = matchMedia('(pointer: coarse)').matches;
  let busy = false;
  let alive = true;
  let cancelDrag: (() => void) | null = null;
  let coins!: HTMLSpanElement;
  let machine!: HTMLDivElement;
  let dialog!: HTMLDialogElement;
  const parts = {} as ShredderParts;
  music.preloadCues(SHRED_SOUNDS);
  preloadCries({ sprites: props.recycling.duplicates.map((mon) => mon.sprite) });
  onCleanup(() => {
    alive = false;
    cancelDrag?.();
    schedule.stop();
    music.stopCues();
  });

  const countTo = (target: number) => {
    const from = balanceShown;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / COUNT_MS);
      balanceShown = Math.round(from + (target - from) * easeOutCubic(progress));
      setBalance(balanceShown);
      if (progress < 1) schedule.frame(step);
    };
    coins.classList.add('is-bumping');
    schedule.later(() => coins.classList.remove('is-bumping'), COUNT_MS);
    schedule.frame(step);
  };

  const shred = async (mon: DuplicateMon, card: HTMLElement) => {
    if (busy) return;
    busy = true;
    card.classList.add('is-dragging');
    const request = api<{ tokens: number; recycling: Recycling }>('/api/me/recycling', { method: 'POST', body: { entry: mon.id } });
    const { feed, sink, strips } = feedShredder(parts, creature.spriteURL({ sprite: mon.sprite, shiny: mon.shiny, gender: mon.gender }));
    machine.classList.add('is-running');
    music.cues(SHRED_SOUNDS, { maxMs: SHRED_CUES_MS });
    schedule.later(() => music.sfx('cry', { sprite: mon.sprite, faint: true }), SHRED_CRY_MS);
    let result: { tokens: number; recycling: Recycling };
    try {
      [result] = await Promise.all([request, sink]);
    } catch (failure) {
      toast((failure as Error).message);
      feed.remove();
      machine.classList.remove('is-running');
      card.classList.remove('is-dragging');
      busy = false;
      return;
    }
    feed.remove();
    dropCoins(parts, result.tokens);
    await strips;
    machine.classList.remove('is-running');
    const user = me();
    if (user?.shop) setMe({ ...user, shop: { ...user.shop, balance: result.recycling.balance } });
    if (!alive) return;
    setRecycling(result.recycling);
    countTo(result.recycling.balance);
    busy = false;
  };

  const askShred = (mon: DuplicateMon, card: HTMLElement) => {
    if (busy) return;
    setAsked({ mon, card });
    flush();
    if (!dialog.open) dialog.showModal();
  };

  const confirmShred = ({ mon, card }: Asked) => {
    dialog.close();
    machine.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    schedule.later(() => void shred(mon, card), SCROLL_BEFORE_SHRED_MS);
  };

  const grab = (event: PointerEvent & { currentTarget: HTMLDivElement }, mon: DuplicateMon) => {
    if (busy || event.button !== 0) return;
    const card = event.currentTarget;
    cancelDrag = startDrag(event, card, { mouth: parts.mouth, machine, schedule, onDrop: () => void shred(mon, card), onTap: () => askShred(mon, card) });
  };

  return (
    <>
      <section class="card shop-head">
        <div class="profile-who">
          <h1>
            <Glyph name="recycle" /> Reciclaje
          </h1>
          <p class="muted small recycle-lead">Tritura tus Pokémon repetidos para ganar tokens. Mientras más raro, más tokens; un shiny vale el triple.</p>
        </div>
        <div class="shop-balance">
          <span ref={coins} class="shop-coins" tabindex="0" data-tip="Tu saldo para comprar en tu perfil">
            <Glyph name="coin" />
            {` ${tokensM(balance())}`}
          </span>
          <a class="btn sm ghost" href="/perfil" data-link="">
            <Glyph name="cap" /> Ir al perfil
          </a>
        </div>
      </section>
      <section class="card recycle-stage">
        <div class="recycle-pile">
          <h2>Tus repetidos</h2>
          <div class="duplicate-grid">
            <For each={recycling().duplicates} fallback={<NoDuplicates />}>
              {(mon) => <DuplicateCard mon={mon} onGrab={(event) => grab(event, mon)} onShred={(card) => void shred(mon, card)} />}
            </For>
          </div>
        </div>
        <div class="recycle-machine">
          <div ref={machine} class="shredder" role="region" aria-label="Trituradora">
            <div ref={(mouth) => (parts.mouth = mouth)} class="shred-mouth">
              <span class="shred-hint">{coarse ? 'Mantén presionado y arrastra aquí · o toca uno' : 'Arrastra aquí'}</span>
            </div>
            <div class="shred-body">
              <span class="shred-teeth" />
              <span class="shred-light" />
              <b>TRITURADORA</b>
              <small>Pokémon repetidos → tokens</small>
            </div>
            <div ref={(output) => (parts.output = output)} class="shred-output" />
            <div ref={(tray) => (parts.tray = tray)} class="shred-tray" />
            <div ref={(gain) => (parts.gain = gain)} class="shred-gain" aria-live="polite" />
          </div>
        </div>
      </section>
      <section class="card recycle-history">
        <h2>Registro</h2>
        <div class="recycle-log">
          <For each={recycling().history.slice(0, SHOWN_HISTORY)} fallback={<p class="muted">Todavía no trituras nada.</p>}>
            {(row) => <HistoryRow row={row} />}
          </For>
        </div>
      </section>
      <dialog ref={dialog} class="info-dlg confirm-dlg" onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()} onClose={() => setAsked(null)}>
        <Show when={asked()} keyed>
          {(ask) => <ShredConfirm mon={ask.mon} onCancel={() => dialog.close()} onConfirm={() => confirmShred(ask)} />}
        </Show>
      </dialog>
    </>
  );
}
