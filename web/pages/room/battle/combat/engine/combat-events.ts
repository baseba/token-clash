import { typeColor } from '../../../../../mon/TypeChips.tsx';
import { signed } from './stages.ts';
import { STATUS_INFO } from './conditions.ts';
import { STAT } from '../../../../../details/format.ts';
import { trainerShort } from '../../../names.ts';
import type { MajorStatus } from '../../../../../api/mon.ts';
import { glyphs, types } from '../../../../../served.ts';
import { element, type Child } from '../../../../../shell/hyperscript.ts';
import type { Arena } from './arena.ts';
import type { BattleFighter, Half } from '../../battle.ts';
import { slotIndex, spotKey, type At, type BoardEvent, type BoardEventOf, type BoardState, type Spot, type SpotKey } from './board.ts';
import {
  ABILITY_NOTE,
  CHARGE_TEXT,
  cantText,
  CURE_TEXT,
  FOCUS_TEXT,
  HURT,
  NOTHING_WHY,
  ROOM,
  SCREEN,
  SCREEN_END,
  SCREEN_GUARDS,
  SIDE_COND,
  STATUS_TEXT,
  TERRAIN,
  VOLATILE,
  VOLATILE_END,
  WEATHER_START,
  WEATHER_TYPE,
  WHY,
  type ScreenKind,
} from './narration.ts';

export interface TellOptions {
  side?: number | null;
  cls?: string | null;
  sub?: boolean;
}

export interface CombatScene {
  readonly dead: boolean;
  readonly view: BoardState;
  readonly mine: number;
  readonly arena: Arena;
  currentMove: { event: BoardEventOf<'move'>; hits: Partial<Record<SpotKey, number>> } | null;
  lastMove: BoardEventOf<'move'> | null;
  draggedSide: number | null;
  half(side: number): Half;
  spotOf(at: At): Spot;
  facing(at: At): At;
  activeOf(at: At): BattleFighter;
  isYou(side: number): boolean;
  teamName(side: number): string | null;
  mon(at: At, name: string | undefined): Child[];
  capFirst(parts: Child[]): Child[];
  tell(parts: Child[], options?: TellOptions): void;
  log(parts: Child, cls?: string): void;
  paint(at: At): number;
  paintSide(side: number): number;
  paintEvery(): void;
  flashSide(side: number, className: string, ms: number): void;
  paintField(): void;
  setActing(at: At | null): void;
  setTurn(text: string): void;
  sound(kind: string, options?: Record<string, unknown>): void;
  moveSound(event: BoardEventOf<'move'>, byPlayer: boolean): void;
  cry(at: At, faint?: boolean): void;
  sendOut(at: At): Promise<void>;
  wait(ms: number): Promise<void>;
  pause(ms: number): Promise<void>;
  trainersReturn(winner: number | null): Promise<void>;
  showResult(winner: number | null): void;
}

export type Played = number | Promise<unknown>;

const HIDDEN_HAZARDS = ['spikes', 'stealthrock', 'stickyweb'];
const ONE_TURN_GUARDS = ['quickguard', 'wideguard', 'craftyshield'];
const FUTURE_SIGHT = { kind: 'attack', moveType: 'psychic', key: 'future-sight', flags: [] };

export const glyphNode = (name: string): Node => glyphs.glyph(name) as Node;

export function typeChipNode(type: string | null | undefined): Node | null {
  if (!type) return null;
  const chip = element('span', { class: 'el' }, types.typeLabel(type));
  chip.style.background = typeColor(type);
  return chip;
}

const typeChipsNode = (list: readonly string[] | null | undefined): Node => element('span', { class: 'els' }, ...(list ?? []).map(typeChipNode));

interface Amount {
  amount: number;
  pct?: boolean;
}

const amountText = (event: Amount): string => (event.pct ? `${event.amount}%` : `${event.amount} PV`);
const hpText = (event: Pick<Amount, 'pct'>, value: number): string => (event.pct ? `${value}%` : `${value}`);
const amountLabel = (event: Amount, sign: string): string => `${sign}${event.amount}${event.pct ? '%' : ''}`;

function aimedAt(scene: CombatScene, event: At & { targets?: { side: number; slot: number }[] }): At[] {
  return event.targets?.length ? event.targets.map((target) => ({ side: target.side, slot: slotIndex(target.slot) })) : [scene.facing(event)];
}

function countHit(hits: Partial<Record<SpotKey, number>>, key: SpotKey): number {
  const count = (hits[key] ?? 0) + 1;
  hits[key] = count;
  return count;
}

async function showDamage(scene: CombatScene, event: BoardEventOf<'damage'>, linger: number) {
  const fighter = scene.activeOf(event);
  const before = fighter.hp;
  scene.arena.flash(scene.spotOf(event), 'hit', 700);
  const notes = [event.crit ? '¡Golpe crítico!' : '', event.eff > 1 ? '¡Es muy eficaz!' : event.eff < 1 ? 'No es muy eficaz…' : ''].filter(Boolean).join(' ');
  scene.tell([...scene.mon(event, fighter.name), ` pierde ${amountText(event)} (${hpText(event, before)} → ${hpText(event, event.hp)})`, notes ? element('span', { class: event.eff < 1 && !event.crit ? 'weak' : 'strong' }, ` ${notes}`) : ''], { side: event.side, sub: true });
  await scene.wait(700);
  if (scene.dead) return;
  fighter.hp = event.hp;
  scene.arena.popNumber(scene.spotOf(event), amountLabel(event, '−'), event.crit ? 'crit' : event.eff > 1 ? 'strong' : event.eff < 1 ? 'weak' : '');
  await scene.wait(scene.paint(event) + linger);
}

async function playHit(scene: CombatScene, move: BoardEventOf<'move'>, event: BoardEventOf<'damage'>, hit: number) {
  const from = scene.arena.spot(scene.spotOf(move));
  scene.moveSound({ ...move, multihit: false }, move.side === scene.mine);
  await scene.arena.fx.move({ ...move, multihit: false }, from, scene.arena.spot(scene.spotOf(event)));
  if (scene.dead) return;
  await showDamage(scene, event, hit > 1 ? 200 : 300);
}

function playMove(scene: CombatScene, event: BoardEventOf<'move'>, lands: boolean): Played {
  scene.arena.toggle(scene.spotOf(event), 'is-hidden-move', false);
  scene.setActing(event);
  scene.currentMove = event.kind === 'attack' ? { event, hits: {} } : null;
  scene.lastMove = event;
  scene.tell([...scene.mon(event, event.name), ' usa ', element('b', { class: 'mvname' }, event.move), event.moveType ? ' ' : '', event.moveType ? typeChipNode(event.moveType) : '', event.why ? element('small', { class: 'why' }, ` · ${WHY[event.why]}`) : ''], { side: event.side });
  if (event.multihit || !lands) return scene.pause(350);
  return Promise.all([
    scene.pause(450),
    scene.wait(250).then(() => {
      if (scene.dead) return;
      scene.moveSound(event, event.side === scene.mine);
      const from = scene.arena.spot(scene.spotOf(event));
      return Promise.all(aimedAt(scene, event).map((target) => scene.arena.fx.move(event, from, scene.arena.spot(scene.spotOf(target)))));
    }),
  ]);
}

function playHurt(scene: CombatScene, event: BoardEventOf<'hurt'>): Played {
  scene.sound('cause', { cause: event.cause });
  const fighter = scene.activeOf(event);
  const before = fighter.hp;
  const position = scene.spotOf(event);
  const spot = scene.arena.spot(position);
  const why = event.cause === 'confusion' ? ' se hiere a sí mismo' : ` pierde ${amountText(event)}${HURT[event.cause ?? ''] ?? ''}`;
  scene.tell([...scene.mon(event, fighter.name), `${why} (${hpText(event, before)} → ${hpText(event, event.hp)}).`], { side: event.side, sub: true, cls: 'weak' });
  return (async () => {
    await (event.cause === 'confusion' ? scene.arena.fx.condition('confusion', spot) : scene.arena.fx.hurt(event.cause ?? undefined, spot, scene.arena.spot(scene.spotOf(scene.facing(event)))));
    if (scene.dead) return;
    if (!STATUS_INFO[event.cause as MajorStatus]) {
      scene.arena.flash(position, 'hit', 700);
      await scene.wait(700);
      if (scene.dead) return;
    }
    fighter.hp = event.hp;
    scene.arena.popNumber(position, amountLabel(event, '−'), 'weak');
    await scene.wait(scene.paint(event) + 300);
  })();
}

function playSwitch(scene: CombatScene, event: BoardEventOf<'switch'>): Played {
  const side = event.side;
  const sideState = scene.view.sides[side];
  const position = scene.spotOf(event);
  const from = event.from || scene.activeOf(event).name;
  const dragged = scene.draggedSide === side;
  const recalling = !event.forced && !dragged && scene.activeOf(event)?.hp > 0;
  const who = scene.isYou(side) ? 'mandas' : `${trainerShort(sideState.name)} manda`;
  if (dragged) {
    scene.draggedSide = null;
    scene.tell(['Sale ', element('b', null, event.name), ' en su lugar.'], { side });
  } else if (event.forced) scene.tell([scene.isYou(side) ? 'Mandas a ' : `${trainerShort(sideState.name)} manda a `, element('b', null, event.name), '.'], { side });
  else scene.tell([scene.isYou(side) ? 'Retiras a ' : `${trainerShort(sideState.name)} retira a `, element('b', null, from), ` y ${who} a `, element('b', null, event.name), '.'], { side });
  return (async () => {
    if (recalling) {
      scene.sound('switch');
      await scene.arena.fx.recall(scene.arena.spot(position));
      if (scene.dead) return;
      await scene.wait(250);
      if (scene.dead) return;
    }
    scene.arena.toggle(position, 'is-hidden-move', false);
    const slot = sideState.slots[event.slot];
    if (slot) slot.fighter = event.to;
    if (event.slot === 0) sideState.active = event.to;
    sideState.team[event.to] = event.mon;
    scene.arena.toggle(position, 'incoming', true);
    scene.paint(event);
    await Promise.all([scene.sendOut(event), scene.pause(1000)]);
  })();
}

function playFaint(scene: CombatScene, event: BoardEventOf<'faint'>): Played {
  scene.arena.toggle(scene.spotOf(event), 'is-hidden-move', false);
  const fighter = scene.activeOf(event);
  scene.setActing(null);
  return (async () => {
    scene.cry(event, true);
    await scene.wait(900);
    if (scene.dead) return;
    scene.sound('faint');
    fighter.hp = 0;
    scene.paint(event);
    await scene.wait(500);
    if (scene.dead) return;
    scene.tell([glyphNode('skull'), ' ', ...scene.mon(event, fighter.name), ' cae rendido.'], { side: event.side, cls: 'ko' });
    await scene.wait(700);
  })();
}

function playEnd(scene: CombatScene, event: BoardEventOf<'end'>): Played {
  const winner = event.winner;
  scene.setActing(null);
  if (event.reason === 'limit') scene.log('Se llegó al límite de turnos: gana quien conserva más vida.', 'weak');
  const pair = (side: number) => scene.teamName(side);
  if (event.reason === 'forfeit' && winner !== null) {
    const loser = 1 - winner;
    const loserPair = pair(loser);
    scene.tell([glyphNode('flag'), ` ${scene.isYou(loser) ? (loserPair ? 'Se rindieron' : 'Te rendiste') : loserPair ? `${loserPair} se rindieron` : `${trainerShort(scene.view.sides[loser].name)} se rindió`}.`], { cls: 'weak' });
  }
  const winnerPair = winner === null ? null : pair(winner);
  scene.tell([winner === null ? 'Empate.' : scene.isYou(winner) ? (winnerPair ? '¡Ganaron la batalla!' : '¡Ganaste la batalla!') : winnerPair ? `¡${winnerPair} ganan la batalla!` : `¡${scene.view.sides[winner].name} gana la batalla!`], { cls: 'win' });
  return (async () => {
    await scene.trainersReturn(winner);
    if (scene.dead) return;
    await scene.wait(600);
    if (scene.dead) return;
    scene.showResult(winner);
    await scene.wait(1500);
  })();
}

function playStatusChange(scene: CombatScene, event: BoardEventOf<'status' | 'cure'>): Played {
  const fighter = scene.activeOf(event);
  const position = scene.spotOf(event);
  if (event.type === 'status') {
    scene.sound('status', { status: event.status });
    fighter.status = event.status;
    scene.paint(event);
    scene.tell([...scene.mon(event, fighter.name), ` ${STATUS_TEXT[event.status]}.`], { side: event.side, sub: true, cls: 'weak' });
    return Promise.all([scene.pause(700), scene.arena.fx.status(event.status, scene.arena.spot(position))]);
  }
  fighter.status = null;
  scene.paint(event);
  scene.tell([...scene.mon(event, fighter.name), ` ${CURE_TEXT[event.status] ?? 'se recupera'}.`], { side: event.side, sub: true });
  return Promise.all([scene.pause(800), scene.arena.fx.impact('fairy', scene.arena.spot(position))]);
}

function playCant(scene: CombatScene, event: BoardEventOf<'cant'>): Played {
  if (event.reason === 'truant') return 0;
  const position = scene.spotOf(event);
  const spot = scene.arena.spot(position);
  scene.tell([...scene.mon(event, event.name), ` ${cantText(event)}`], { side: event.side, cls: event.reason === 'flinch' ? null : 'weak' });
  if (STATUS_INFO[event.reason as MajorStatus]) {
    scene.sound('status', { status: event.reason });
    return Promise.all([scene.pause(900), scene.arena.fx.status(event.reason, spot)]);
  }
  if (event.reason === 'attract') {
    scene.sound('condition', { kind: 'attract' });
    return Promise.all([scene.pause(900), scene.arena.fx.condition('attract', spot)]);
  }
  if (event.reason === 'flinch') {
    scene.arena.popNumber(position, '¡Retrocede!', 'status');
    scene.arena.flash(position, 'flinch', 500);
    return Promise.all([scene.pause(1000), scene.arena.fx.condition('flinch', spot)]);
  }
  return 900;
}

function playCondition(scene: CombatScene, event: BoardEventOf<'confused' | 'infatuated' | 'volatile' | 'volatileEnd' | 'perish'>): Played {
  const spot = scene.arena.spot(scene.spotOf(event));
  const fighter = scene.activeOf(event);
  switch (event.type) {
    case 'confused':
      scene.tell([...scene.mon(event, event.name), ' está confuso…'], { side: event.side, sub: true, cls: 'weak' });
      scene.sound('condition', { kind: 'confusion' });
      return Promise.all([scene.pause(800), scene.arena.fx.condition('confusion', spot)]);
    case 'infatuated':
      scene.tell([...scene.mon(event, event.name), ` está enamorado de ${event.by}.`], { side: event.side, sub: true, cls: 'weak' });
      scene.sound('condition', { kind: 'attract' });
      return Promise.all([scene.pause(800), scene.arena.fx.condition('attract', spot)]);
    case 'volatile':
      fighter.volatiles = { ...fighter.volatiles, [event.kind]: event.kind === 'perish' ? 4 : event.kind === 'bound' ? event.move : true };
      scene.paint(event);
      scene.tell([...scene.mon(event, event.name), ` ${VOLATILE[event.kind]?.(event) ?? ''}`], { side: event.side, sub: true, cls: 'weak' });
      scene.sound('condition', { kind: event.kind });
      return Promise.all([scene.pause(900), scene.arena.fx.condition(event.kind, spot)]);
    case 'volatileEnd':
      if (fighter.volatiles) delete fighter.volatiles[event.kind];
      scene.paint(event);
      scene.tell([...scene.mon(event, event.name), ` ${(VOLATILE_END[event.kind] ?? VOLATILE_END.confusion)(event)}`], { side: event.side, sub: true });
      return 700;
    case 'perish':
      fighter.volatiles = { ...fighter.volatiles, perish: event.count + 1 };
      scene.paint(event);
      scene.tell(['Canto mortal: a ', ...scene.mon(event, event.name), ` le quedan ${event.count}.`], { side: event.side, sub: true, cls: 'weak' });
      return Promise.all([scene.pause(800), scene.arena.fx.condition('perish', spot)]);
  }
}

function playField(scene: CombatScene, event: BoardEventOf<'weather' | 'weatherEnd' | 'terrain' | 'terrainEnd' | 'fieldStart' | 'fieldEnd'>): Played {
  const view = scene.view;
  switch (event.type) {
    case 'weather':
      view.field = { ...view.field, weather: event.weather, weatherSuppressed: false };
      scene.paintField();
      scene.tell([WEATHER_START[event.weather] ?? 'Cambia el clima.']);
      scene.sound('weather', { weather: event.weather, type: WEATHER_TYPE[event.weather] });
      return Promise.all([scene.pause(900), scene.arena.fx.weather(event.weather, WEATHER_TYPE[event.weather] ?? 'normal')]);
    case 'weatherEnd':
      view.field = { ...view.field, weather: null };
      scene.paintField();
      scene.tell(['El clima vuelve a la normalidad.'], { cls: 'weak' });
      return 700;
    case 'terrain':
      view.field = { ...view.field, terrain: event.terrain };
      scene.paintField();
      scene.tell([`Aparece un ${TERRAIN[event.terrain]?.name ?? 'campo'}.`]);
      scene.sound('terrain', { terrain: event.terrain });
      return Promise.all([scene.pause(900), scene.arena.fx.terrain(event.terrain)]);
    case 'terrainEnd':
      view.field = { ...view.field, terrain: null };
      scene.paintField();
      scene.tell(['El campo vuelve a la normalidad.'], { cls: 'weak' });
      return 700;
    case 'fieldStart':
      view.field = { ...view.field, rooms: { ...(view.field.rooms || {}), [event.kind]: true } };
      scene.paintField();
      scene.tell([ROOM[event.kind]?.start ?? '']);
      return 900;
    case 'fieldEnd': {
      const rooms = { ...(view.field.rooms || {}) };
      delete rooms[event.kind];
      view.field = { ...view.field, rooms };
      scene.paintField();
      scene.tell([ROOM[event.kind]?.end ?? ''], { cls: 'weak' });
      return 700;
    }
  }
}

function playSide(scene: CombatScene, event: BoardEventOf<'screen' | 'screenEnd' | 'hazard' | 'hazardEnd' | 'sideStart' | 'sideEnd' | 'teamCured' | 'revive'>): Played {
  const side = scene.view.sides[event.side];
  const team = trainerShort(side.name);
  switch (event.type) {
    case 'screen':
      side.screens = { ...(side.screens || {}), [event.screen]: event.turns };
      scene.paintSide(event.side);
      scene.tell([`${SCREEN[event.screen as ScreenKind]} protege al equipo de ${team} contra ${SCREEN_GUARDS[event.screen as ScreenKind]}.`], { side: event.side });
      return 900;
    case 'screenEnd': {
      const rest = { ...(side.screens || {}) };
      delete rest[event.screen];
      side.screens = rest;
      scene.paintSide(event.side);
      if (event.cause === 'broken') scene.flashSide(event.side, 'hit', 700);
      scene.tell([(SCREEN_END[event.cause] ?? SCREEN_END.time)(SCREEN[event.screen as ScreenKind], team)], { side: event.side, cls: event.cause === 'time' ? 'weak' : null });
      return 800;
    }
    case 'hazard':
      scene.tell([`Púas tóxicas rodean al equipo de ${team}.`], { side: event.side, cls: 'weak' });
      return 800;
    case 'hazardEnd':
      scene.tell([`Desaparecen las púas tóxicas del lado de ${team}.`], { side: event.side });
      return 700;
    case 'sideStart':
      if (HIDDEN_HAZARDS.includes(event.kind)) side.hazards = { ...(side.hazards || {}), [event.kind]: event.kind === 'spikes' ? (event.layers ?? true) : true };
      else if (event.kind === 'wish') side.wish = true;
      else if (!ONE_TURN_GUARDS.includes(event.kind)) side.conds = { ...(side.conds || {}), [event.kind]: true };
      scene.paintSide(event.side);
      scene.tell([SIDE_COND[event.kind]?.start(team, event) ?? ''], { side: event.side });
      return 900;
    case 'sideEnd':
      if (side.hazards && event.kind in side.hazards) side.hazards = { ...side.hazards, [event.kind]: event.kind === 'spikes' ? 0 : false };
      if (side.conds) delete side.conds[event.kind];
      scene.paintSide(event.side);
      scene.tell([SIDE_COND[event.kind]?.end?.(team) ?? ''], { side: event.side, cls: 'weak' });
      return 700;
    case 'teamCured':
      for (const member of side.team) if (member.hp > 0) member.status = null;
      scene.paintSide(event.side);
      scene.tell([`El equipo de ${team} se cura de sus problemas de estado.`], { side: event.side });
      return 900;
    case 'revive': {
      const member = side.team[event.index];
      if (member) Object.assign(member, { hp: member.hpPercent ? Math.round((event.hp / event.max) * 100) : event.hp, status: null });
      scene.paintSide(event.side);
      scene.tell(['¡', element('b', null, event.name), ' vuelve a la vida!'], { side: event.side });
      return 1000;
    }
  }
}

function playFighterChange(scene: CombatScene, event: BoardEventOf<'boost' | 'boostsReset' | 'boosts' | 'stats' | 'ability' | 'abilityChange' | 'types' | 'form' | 'transform' | 'heal'>): Played {
  const fighter = scene.activeOf(event);
  switch (event.type) {
    case 'boost': {
      const [, word] = STAT[event.stat] ?? [event.stat, event.stat];
      const up = event.by > 0;
      scene.sound(up ? 'up' : 'down');
      scene.arena.fx.stat(up, scene.arena.spot(scene.spotOf(event)));
      fighter.boosts = { ...fighter.boosts, [event.stat]: event.stage };
      scene.paint(event);
      scene.tell([...scene.mon(event, fighter.name), ` ${up ? 'sube' : 'baja'} su ${word}${Math.abs(event.by) >= 2 ? ' mucho' : ''} `, element('span', { class: `stat-delta ${up ? 'up' : 'down'}` }, `${up ? '▲' : '▼'} ${signed(event.stage)}`), '.'], { side: event.side, sub: true });
      return 900;
    }
    case 'boostsReset':
      fighter.boosts = Object.fromEntries(Object.keys(fighter.boosts || {}).map((key) => [key, 0]));
      scene.paint(event);
      scene.tell(['Se anulan los cambios de características de ', ...scene.mon(event, event.name), '.'], { side: event.side, sub: true });
      return 800;
    case 'boosts':
      fighter.boosts = { ...event.boosts };
      scene.paint(event);
      scene.tell(['Cambian las características de ', ...scene.mon(event, event.name), '.'], { side: event.side, sub: true });
      return 800;
    case 'stats':
      if (!fighter.hpPercent) fighter.stats = { ...event.stats };
      scene.paint(event);
      scene.tell(['Cambian las stats de ', ...scene.mon(event, event.name), '.'], { side: event.side, sub: true });
      return 800;
    case 'ability': {
      if (event.look) {
        Object.assign(fighter, event.look);
        scene.paint(event);
      }
      if (event.info) fighter.abilityInfo = event.info;
      scene.arena.abilityPop(scene.spotOf(event), event.name ?? '', String(event.ability ?? ''));
      const note = event.note && ABILITY_NOTE[event.note] ? ` ${ABILITY_NOTE[event.note](event)}` : '';
      scene.tell([element('span', { class: 'ab-tag' }, String(event.ability ?? '')), ' de ', ...scene.mon(event, event.name), note ? `:${note}` : '.'], { side: event.side, sub: true });
      return note ? 1400 : 1200;
    }
    case 'abilityChange': {
      const ability = event.ability;
      fighter.abilityInfo = ability;
      scene.paint(event);
      scene.tell([...scene.mon(event, fighter.name), ` ahora tiene la habilidad ${ability?.name ?? '—'}.`], { side: event.side, sub: true });
      return 800;
    }
    case 'types':
      fighter.types = event.types;
      scene.paint(event);
      scene.tell([...scene.mon(event, fighter.name), ' ahora es de tipo ', typeChipsNode(event.types), '.'], { side: event.side, sub: true });
      return 800;
    case 'form':
      Object.assign(fighter, { stats: event.stats, types: event.types, hp: event.hp, ...(event.sprite ? { sprite: event.sprite } : {}) });
      scene.paint(event);
      return 700;
    case 'transform':
      Object.assign(fighter, { sprite: event.sprite, floats: event.floats, types: event.types, stats: event.stats, moves: event.moves, boosts: event.boosts });
      scene.paint(event);
      scene.tell([...scene.mon(event, fighter.name), ` se transforma en ${event.into}.`], { side: event.side, sub: true });
      return 1000;
    case 'heal': {
      scene.sound('heal');
      const before = fighter.hp;
      fighter.hp = event.hp;
      scene.arena.popNumber(scene.spotOf(event), amountLabel(event, '+'), 'heal');
      const hpMs = scene.paint(event);
      scene.tell([...scene.mon(event, fighter.name), ` recupera ${amountText(event)} (${hpText(event, before)} → ${hpText(event, event.hp)}).`], { side: event.side, sub: true });
      return Math.max(1000, hpMs + 300);
    }
  }
}

type NoteEvent = BoardEventOf<
  | 'miss'
  | 'nothing'
  | 'focus'
  | 'dragged'
  | 'item'
  | 'immune'
  | 'hits'
  | 'fizzle'
  | 'notarget'
  | 'replace'
  | 'protect'
  | 'protectBroken'
  | 'endured'
  | 'futureStart'
  | 'wish'
  | 'healingWish'
  | 'stickyWeb'
  | 'destinyBond'
  | 'grudge'
  | 'pp'
  | 'learned'
  | 'snatched'
  | 'bounced'
  | 'bide'
  | 'magnitude'
>;

function playNote(scene: CombatScene, event: NoteEvent): Played {
  const mon = (name: string) => scene.mon(event, name);
  const at = { side: event.side };
  switch (event.type) {
    case 'miss': {
      scene.sound('miss');
      const move = scene.lastMove;
      const dodgers = aimedAt(scene, move && move.side === event.side && move.slot === event.slot ? move : event);
      if (dodgers.length !== 1) {
        scene.tell(['falla.'], { ...at, sub: true, cls: 'weak' });
        return 900;
      }
      const [target] = dodgers;
      scene.tell(['falla: ', ...scene.mon(target, scene.activeOf(target).name), ' lo esquiva.'], { ...at, sub: true, cls: 'weak' });
      return 900;
    }
    case 'nothing':
      if (event.reason === 'splash') {
        scene.tell(['¡Pero no pasa nada!'], { ...at, sub: true, cls: 'weak' });
        return 800;
      }
      scene.tell(['¡pero falló!', event.reason ? element('small', { class: 'why' }, ` · ${NOTHING_WHY[event.reason]}`) : ''], { ...at, sub: true, cls: 'weak' });
      return event.reason ? 1100 : 800;
    case 'focus':
      scene.tell([...mon(event.name), ` ${FOCUS_TEXT[event.key] ?? 'se prepara…'}`], { ...at, sub: true });
      return 800;
    case 'dragged':
      scene.draggedSide = event.side;
      scene.tell(['¡', ...mon(event.name), ' es arrastrado fuera del combate!'], { ...at, cls: 'weak' });
      return 800;
    case 'item':
      scene.tell([...mon(event.name), event.usedUp ? ' usó su ' : ': ', element('span', { class: 'ab-tag' }, event.item), event.usedUp ? ' y se le acabó.' : '.'], { ...at, sub: true });
      return 900;
    case 'immune':
      scene.tell(['no afecta a ', ...scene.mon(event, scene.activeOf(event).name), '.'], { side: 1 - event.side, sub: true, cls: 'weak' });
      return 900;
    case 'hits':
      scene.tell([`¡${event.count} golpes!`], { side: 1 - event.side, sub: true });
      return 600;
    case 'fizzle':
      scene.tell([event.weather === 'heavyrain' ? 'el ataque se apaga con el diluvio.' : 'el ataque se evapora con el sol abrasador.'], { ...at, sub: true, cls: 'weak' });
      return 800;
    case 'notarget':
      scene.tell(['no hay a quién atacar.'], { ...at, sub: true, cls: 'weak' });
      return 600;
    case 'replace':
      scene.tell([scene.isYou(event.side) ? 'Elige quién entra.' : `${trainerShort(scene.view.sides[event.side].name)} elige quién entra…`], { ...at, cls: 'weak' });
      return 500;
    case 'protect':
      scene.tell([...mon(event.name), event.kind === 'endure' ? ' se prepara para aguantar.' : ' se protege.'], { ...at, sub: true });
      return 700;
    case 'protectBroken':
      scene.tell(['¡Rompe la protección de ', ...mon(event.name), '!'], { ...at, sub: true });
      return 700;
    case 'endured':
      scene.tell(['¡', ...mon(event.name), ' aguantó el golpe!'], { ...at, sub: true });
      return 800;
    case 'futureStart':
      scene.tell([...mon(event.name), ` prevé un ataque: ${event.move}.`], { ...at, sub: true });
      return 800;
    case 'wish':
      scene.tell([`¡Se cumple el deseo de ${event.name}!`], at);
      return 700;
    case 'healingWish':
      scene.tell([...mon(event.name), event.kind === 'lunardance' ? ' recibe el baile lunar.' : ' recibe el deseo de cura.'], at);
      return 800;
    case 'stickyWeb':
      scene.tell([...mon(event.name), ' queda atrapado en la red viscosa.'], { ...at, sub: true, cls: 'weak' });
      return 700;
    case 'destinyBond':
      scene.tell([`${event.from} se lleva consigo a `, ...mon(event.name), '.'], { ...at, cls: 'weak' });
      return 900;
    case 'grudge':
      scene.tell(['Por el rencor, ', ...mon(event.name), ` pierde todos los PP de ${event.move}.`], { ...at, cls: 'weak' });
      return 800;
    case 'pp':
      scene.tell([...mon(event.name), ` pierde ${event.lost} PP de ${event.move}.`], { ...at, sub: true, cls: 'weak' });
      return 700;
    case 'learned':
      scene.tell([...mon(event.name), ` aprende ${event.move}.`], { ...at, sub: true });
      return 800;
    case 'snatched':
      scene.tell(['¡', ...mon(event.name), ` roba ${event.move}!`], at);
      return 800;
    case 'bounced':
      scene.tell(['¡', ...mon(event.name), ` devuelve ${event.move}!`], at);
      return 800;
    case 'bide':
      scene.tell([...mon(event.name), ' está aguantando.'], { ...at, sub: true });
      return 700;
    case 'magnitude':
      scene.tell([`¡Magnitud ${event.magnitude}!`], { ...at, sub: true });
      return 600;
  }
}

export function playEvent(scene: CombatScene, event: BoardEvent, lands = true): Played {
  switch (event.type) {
    case 'turn':
      scene.currentMove = null;
      scene.lastMove = null;
      scene.setActing(null);
      scene.setTurn(`Turno ${event.turn}`);
      scene.log(`Turno ${event.turn}`, 'turn');
      return 350;
    case 'move':
      return playMove(scene, event, lands);
    case 'damage': {
      scene.sound('hit', { eff: event.eff, crit: event.crit });
      const move = scene.currentMove;
      const hit = move && !(move.event.side === event.side && move.event.slot === event.slot) ? countHit(move.hits, spotKey(scene.spotOf(event))) : 0;
      if (move && hit > 0 && (move.event.multihit || hit > 1)) return playHit(scene, move.event, event, hit);
      return showDamage(scene, event, 600);
    }
    case 'charging': {
      const position = scene.spotOf(event);
      const spot = scene.arena.spot(position);
      if (event.hidden) scene.arena.toggle(position, 'is-hidden-move', true);
      const text = CHARGE_TEXT[event.key];
      scene.tell([...scene.capFirst(scene.mon(event, event.name)), text ? ` ${text}` : ` se prepara para usar ${event.move}…`], { side: event.side });
      scene.log([...scene.capFirst(scene.mon(event, event.name)), ` carga ${event.move}: atacará el próximo turno.`], 'weak');
      scene.sound('charge', { key: event.key, byPlayer: event.side === scene.mine });
      return Promise.all([scene.pause(1300), scene.arena.fx.charge(event.key, spot, scene.arena.spot(scene.spotOf(scene.facing(event))))]);
    }
    case 'status':
    case 'cure':
      return playStatusChange(scene, event);
    case 'cant':
      return playCant(scene, event);
    case 'hurt':
      return playHurt(scene, event);
    case 'faint':
      return playFaint(scene, event);
    case 'switch':
      return playSwitch(scene, event);
    case 'switchOut':
      scene.tell([...scene.mon(event, event.name), ' vuelve con su entrenador.'], { side: event.side, sub: true });
      scene.sound('switch');
      return Promise.all([scene.pause(700), scene.arena.fx.recall(scene.arena.spot(scene.spotOf(event)))]);
    case 'protected':
      scene.sound('condition', { kind: 'protect' });
      scene.tell(['¡', ...scene.mon(event, event.name), ' se protegió!'], { side: event.side, sub: true, cls: 'weak' });
      return Promise.all([scene.pause(800), scene.arena.fx.condition('protect', scene.arena.spot(scene.spotOf(event)))]);
    case 'subDamage':
      scene.arena.flash(scene.spotOf(event), 'hit', 700);
      scene.tell(['El sustituto de ', ...scene.mon(event, event.name), ' recibe el golpe.'], { side: event.side, sub: true });
      return 800;
    case 'futureHit':
      scene.arena.flash(scene.spotOf(event), 'hit', 700);
      scene.tell(['¡', element('b', null, event.move), ' golpea a ', ...scene.mon(event, event.name), '!'], { side: event.side });
      return Promise.all([scene.pause(700), scene.arena.fx.move(FUTURE_SIGHT, scene.arena.spot(scene.spotOf(scene.facing(event))), scene.arena.spot(scene.spotOf(event)))]);
    case 'courtChange': {
      const [left, right] = scene.view.sides;
      [left.hazards, right.hazards] = [right.hazards, left.hazards];
      [left.conds, right.conds] = [right.conds, left.conds];
      [left.screens, right.screens] = [right.screens, left.screens];
      [left.toxicSpikes, right.toxicSpikes] = [right.toxicSpikes, left.toxicSpikes];
      scene.paintEvery();
      scene.tell(['Los dos equipos intercambian sus efectos de campo.']);
      return 900;
    }
    case 'allySwitch': {
      const slots = scene.view.sides[event.team].slots;
      [slots[0], slots[1]] = [slots[1], slots[0]];
      scene.paintEvery();
      scene.tell(['Los dos Pokémon ', scene.isYou(event.team) ? 'de tu lado' : 'del rival', ' cambian de lugar.'], { side: event.team });
      scene.sound('switch');
      return 900;
    }
    case 'end':
      return playEnd(scene, event);
    case 'weather':
    case 'weatherEnd':
    case 'terrain':
    case 'terrainEnd':
    case 'fieldStart':
    case 'fieldEnd':
      return playField(scene, event);
    case 'screen':
    case 'screenEnd':
    case 'hazard':
    case 'hazardEnd':
    case 'sideStart':
    case 'sideEnd':
    case 'teamCured':
    case 'revive':
      return playSide(scene, event);
    case 'boost':
    case 'boostsReset':
    case 'boosts':
    case 'stats':
    case 'ability':
    case 'abilityChange':
    case 'types':
    case 'form':
    case 'transform':
    case 'heal':
      return playFighterChange(scene, event);
    case 'confused':
    case 'infatuated':
    case 'volatile':
    case 'volatileEnd':
    case 'perish':
      return playCondition(scene, event);
    case 'miss':
    case 'nothing':
    case 'focus':
    case 'dragged':
    case 'item':
    case 'immune':
    case 'hits':
    case 'fizzle':
    case 'notarget':
    case 'replace':
    case 'protect':
    case 'protectBroken':
    case 'endured':
    case 'futureStart':
    case 'wish':
    case 'healingWish':
    case 'stickyWeb':
    case 'destinyBond':
    case 'grudge':
    case 'pp':
    case 'learned':
    case 'snatched':
    case 'bounced':
    case 'bide':
    case 'magnitude':
      return playNote(scene, event);
  }
}
