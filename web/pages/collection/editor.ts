import { createMemo, createSignal, onCleanup, untrack } from 'solid-js';
import { api } from '../../api/client.ts';
import type { StatKey, Stats } from '../../api/mon.ts';
import { natures } from '../../served.ts';
import { setMe, type Me } from '../../auth/session.ts';
import { toast } from '../../state/toast.ts';
import { buildChanges, HIDDEN_POWER, sameBuild, savedBuild, spread, statsWith, withEv, type MonBuild, type MonDetail, type MoveOption, type MoveOrigin } from './collection.ts';
import { playClass } from '../../lib/play-class.ts';

export interface HiddenPowerShift {
  from: string;
  serial: number;
}

export interface MoveFilter {
  query: string;
  origin: MoveOrigin | 'all';
  onlyUsable: boolean;
}

export type MonEditor = ReturnType<typeof createMonEditor>;

export function createMonEditor(initial: MonDetail, panel: () => HTMLElement | undefined) {
  const [mon, setMon] = createSignal(initial);
  const [saved, setSaved] = createSignal<MonBuild>(savedBuild(initial));
  const [build, setBuild] = createSignal<MonBuild>(savedBuild(initial));
  const [saving, setSaving] = createSignal(false);
  const [shift, setShift] = createSignal<HiddenPowerShift | null>(null);
  const [filter, setFilter] = createSignal<MoveFilter>({ query: '', origin: 'all', onlyUsable: true });
  const dirty = createMemo(() => !sameBuild(build(), saved()));
  const edit = (change: Partial<MonBuild>) => setBuild((current) => ({ ...current, ...change }));
  let alive = true;
  onCleanup(() => (alive = false));
  const hiddenPower = createMemo(() => natures.hiddenPowerType(build().nature));
  const movepool = createMemo((): MoveOption[] => mon().movepool.map((move) => (move.key === HIDDEN_POWER ? { ...move, type: hiddenPower() } : move)));
  const moveByKey = createMemo(() => new Map(movepool().map((move) => [move.key, move])));
  const stats = createMemo(() => statsWith(mon(), build().nature, mon().ivs, build().evs));
  const savedStats = createMemo(() => statsWith(mon(), saved().nature, mon().ivs, saved().evs));
  const nature = createMemo(() => mon().natureOptions.find((option) => option.key === build().nature) ?? mon().currentNature);

  function open(next: MonDetail) {
    setMon(next);
    setSaved(savedBuild(next));
    setBuild(savedBuild(next));
    setShift(null);
  }

  function pickNature(key: string) {
    const current = untrack(build).nature;
    if (key === current) return;
    const before = natures.hiddenPowerType(current);
    edit({ nature: key });
    if (untrack(mon).movepool.some((move) => move.key === HIDDEN_POWER) && natures.hiddenPowerType(key) !== before) setShift({ from: before, serial: (untrack(shift)?.serial ?? 0) + 1 });
  }

  function toggleMove(key: string, slots: HTMLElement | undefined) {
    const moves = untrack(build).moves;
    const maxMoves = untrack(mon).maxMoves;
    if (moves.includes(key)) {
      if (moves.length === 1) return toast('Necesita al menos un movimiento.');
      return edit({ moves: moves.filter((move) => move !== key) });
    }
    if (moves.length >= maxMoves) {
      playClass(slots, 'shake');
      return toast(`Ya tiene ${maxMoves}: quita uno de arriba primero.`);
    }
    edit({ moves: [...moves, key] });
  }

  async function save() {
    setSaving(true);
    const sent = untrack(build);
    try {
      const next = (await api<{ mon: MonDetail }>(`/api/me/mons/${untrack(mon).uid}`, { method: 'PUT', body: buildChanges(sent, untrack(saved)) })).mon;
      setMon(next);
      setSaved({ ...sent, moves: sent.moves.slice(), evs: { ...sent.evs } });
      setMe((await api<{ me: Me }>('/api/me')).me);
      if (alive) playClass(panel(), 'saved', 900);
      toast(`${next.name} quedó listo para pelear.`);
    } catch (failure) {
      if (alive) playClass(panel(), 'shake');
      toast((failure as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function rename() {
    const { uid, speciesName, nickname } = untrack(mon);
    const name = window.prompt(`Apodo para ${speciesName} (vacío para quitarlo)`, nickname || '');
    if (name === null) return;
    try {
      const { me } = await api<{ me: Me }>('/api/me', { method: 'PUT', body: { nickname: { id: uid, name } } });
      setMe(me);
      const renamed = me.roster.find((entry) => entry.uid === uid);
      if (renamed) setMon((current) => ({ ...current, name: renamed.name, nickname: renamed.nickname }));
    } catch (failure) {
      toast((failure as Error).message);
    }
  }

  return {
    mon,
    open,
    rename,
    build,
    saved,
    saving,
    dirty,
    shift,
    filter,
    movepool,
    moveByKey,
    stats,
    savedStats,
    nature,
    pickNature,
    toggleMove,
    save,
    setFilter: (change: Partial<MoveFilter>) => setFilter((current) => ({ ...current, ...change })),
    setAbility: (key: string) => edit({ ability: key }),
    setEv(key: StatKey, raw: string | number): number {
      const evs = withEv(untrack(build).evs, key, raw);
      edit({ evs });
      return evs[key];
    },
    setEvs: (evs: Stats) => edit({ evs: { ...evs } }),
    clearEvs: () => edit({ evs: spread({}) }),
    discard: () => setBuild({ ...untrack(saved), moves: untrack(saved).moves.slice(), evs: { ...untrack(saved).evs } }),
  };
}
