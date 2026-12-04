import { typeColor } from '../../../../../mon/TypeChips.tsx';
import { signed } from '../stages.ts';
import { STATUS_INFO } from '../conditions.ts';
import { STAT } from '../../../../../details/format.ts';
import { trainerShort } from '../../../names.ts';
import type { BoostKey, MajorStatus } from '../../../../../api/mon.ts';
import { glyphs, types } from '../../../../../served.ts';
import { h, type Child } from '../../../../../shell/hyperscript.ts';
import type { Arena } from './arena.ts';
import { sleep, type BattleEvent, type BattleFighter, type BattleState, type Position } from '../../battle.ts';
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
  readonly view: BattleState;
  readonly mine: number;
  readonly arena: Arena;
  currentMove: { event: BattleEvent; hits: number } | null;
  draggedSide: number | null;
  pos(side: number): Position;
  activeOf(side: number): BattleFighter;
  isYou(side: number): boolean;
  mon(side: number, name: string | undefined): Child[];
  capFirst(parts: Child[]): Child[];
  tell(parts: Child[], options?: TellOptions): void;
  log(parts: Child, cls?: string): void;
  paint(side: number): number;
  paintField(): void;
  setActing(side: number | null): void;
  setTurn(text: string): void;
  sound(kind: string, options?: Record<string, unknown>): void;
  moveSound(event: BattleEvent, byPlayer: boolean): void;
  cry(side: number, faint?: boolean): void;
  sendOut(side: number): Promise<void>;
  wait(ms: number): Promise<void>;
  trainersReturn(winner: number | null): Promise<void>;
  showResult(winner: number | null): void;
}

export type Played = number | Promise<unknown>;

const HIDDEN_HAZARDS = ['spikes', 'stealthrock', 'stickyweb'];
const ONE_TURN_GUARDS = ['quickguard', 'wideguard', 'craftyshield', 'matblock'];
const FUTURE_SIGHT = { kind: 'attack', type: 'psychic', key: 'future-sight', flags: [] };

export const glyphNode = (name: string): Node => glyphs.glyph(name) as Node;

export function typeChipNode(type: string | null | undefined): Node | null {
  if (!type) return null;
  const chip = h('span', { class: 'el' }, types.typeLabel(type));
  chip.style.background = typeColor(type);
  return chip;
}

const typeChipsNode = (list: readonly string[] | null | undefined): Node => h('span', { class: 'els' }, ...(list ?? []).map(typeChipNode));

const amountText = (event: BattleEvent): string => (event.pct ? `${event.amount}%` : `${event.amount} PV`);
const hpText = (event: BattleEvent, value: number | undefined): string => (event.pct ? `${value}%` : `${value}`);
const amountLabel = (event: BattleEvent, sign: string): string => `${sign}${event.amount}${event.pct ? '%' : ''}`;

async function showDamage(scene: CombatScene, event: BattleEvent, linger: number) {
  const fighter = scene.activeOf(event.side);
  const before = fighter.hp;
  scene.arena.flash(scene.pos(event.side), 'hit', 700);
  const notes = [event.crit ? '¡Golpe crítico!' : '', event.eff! > 1 ? '¡Es muy eficaz!' : event.eff! < 1 ? 'No es muy eficaz…' : ''].filter(Boolean).join(' ');
  scene.tell([...scene.mon(event.side, fighter.name), ` pierde ${amountText(event)} (${hpText(event, before)} → ${hpText(event, event.hp)})`, notes ? h('span', { class: event.eff! < 1 && !event.crit ? 'weak' : 'strong' }, ` ${notes}`) : ''], { side: event.side, sub: true });
  await scene.wait(700);
  if (scene.dead) return;
  fighter.hp = event.hp!;
  scene.arena.popNumber(scene.pos(event.side), amountLabel(event, '−'), event.crit ? 'crit' : event.eff! > 1 ? 'strong' : event.eff! < 1 ? 'weak' : '');
  await scene.wait(scene.paint(event.side) + linger);
}

async function playHit(scene: CombatScene, event: BattleEvent, hit: number) {
  const move = scene.currentMove!.event;
  const from = scene.arena.spot(scene.pos(move.side));
  scene.moveSound({ ...move, multihit: false }, move.side === scene.mine);
  await scene.arena.fx.move({ ...move, multihit: false }, from, scene.arena.spot(scene.pos(event.side)));
  if (scene.dead) return;
  await showDamage(scene, event, hit > 1 ? 200 : 300);
}

function playMove(scene: CombatScene, event: BattleEvent, lands: boolean): Played {
  scene.arena.toggle(scene.pos(event.side), 'is-hidden-move', false);
  scene.setActing(event.side);
  scene.currentMove = event.kind === 'attack' ? { event, hits: 0 } : null;
  scene.tell([...scene.mon(event.side, event.name), ' usa ', h('b', { class: 'mvname' }, event.move), event.type ? ' ' : '', event.type ? typeChipNode(event.type) : '', event.why ? h('small', { class: 'why' }, ` · ${WHY[event.why]}`) : ''], { side: event.side });
  if (event.multihit || !lands) return sleep(350);
  return Promise.all([
    sleep(450),
    scene.wait(250).then(() => {
      if (scene.dead) return;
      scene.moveSound(event, event.side === scene.mine);
      return scene.arena.fx.move(event, scene.arena.spot(scene.pos(event.side)), scene.arena.spot(scene.pos(1 - event.side)));
    }),
  ]);
}

function playHurt(scene: CombatScene, event: BattleEvent): Played {
  scene.sound('cause', { cause: event.cause });
  const fighter = scene.activeOf(event.side);
  const before = fighter.hp;
  const position = scene.pos(event.side);
  const spot = scene.arena.spot(position);
  const why = event.cause === 'confusion' ? ' se hiere a sí mismo' : ` pierde ${amountText(event)}${HURT[event.cause!] ?? ''}`;
  scene.tell([...scene.mon(event.side, fighter.name), `${why} (${hpText(event, before)} → ${hpText(event, event.hp)}).`], { side: event.side, sub: true, cls: 'weak' });
  return (async () => {
    await (event.cause === 'confusion' ? scene.arena.fx.condition('confusion', spot) : scene.arena.fx.hurt(event.cause, spot, scene.arena.spot(scene.pos(1 - event.side))));
    if (scene.dead) return;
    if (!STATUS_INFO[event.cause as MajorStatus]) {
      scene.arena.flash(position, 'hit', 700);
      await scene.wait(700);
      if (scene.dead) return;
    }
    fighter.hp = event.hp!;
    scene.arena.popNumber(position, amountLabel(event, '−'), 'weak');
    await scene.wait(scene.paint(event.side) + 300);
  })();
}

function playSwitch(scene: CombatScene, event: BattleEvent): Played {
  const side = event.side;
  const sideState = scene.view.sides[side];
  const position = scene.pos(side);
  const from = event.from || scene.activeOf(side).name;
  const dragged = scene.draggedSide === side;
  const recalling = !event.forced && !dragged && scene.activeOf(side)?.hp > 0;
  const who = scene.isYou(side) ? 'mandas' : `${trainerShort(sideState.name)} manda`;
  if (dragged) {
    scene.draggedSide = null;
    scene.tell(['Sale ', h('b', null, event.name), ' en su lugar.'], { side });
  } else if (event.forced) scene.tell([scene.isYou(side) ? 'Mandas a ' : `${trainerShort(sideState.name)} manda a `, h('b', null, event.name), '.'], { side });
  else scene.tell([scene.isYou(side) ? 'Retiras a ' : `${trainerShort(sideState.name)} retira a `, h('b', null, from), ` y ${who} a `, h('b', null, event.name), '.'], { side });
  return (async () => {
    if (recalling) {
      scene.sound('switch');
      await scene.arena.fx.recall(scene.arena.spot(position));
      if (scene.dead) return;
      await scene.wait(250);
      if (scene.dead) return;
    }
    scene.arena.toggle(position, 'is-hidden-move', false);
    sideState.active = event.to!;
    if (event.mon) sideState.team[event.to!] = event.mon;
    if (event.look) Object.assign(scene.activeOf(side), event.look);
    scene.arena.toggle(position, 'incoming', true);
    scene.paint(side);
    await Promise.all([scene.sendOut(side), sleep(1000)]);
  })();
}

function playFaint(scene: CombatScene, event: BattleEvent): Played {
  scene.arena.toggle(scene.pos(event.side), 'is-hidden-move', false);
  const fighter = scene.activeOf(event.side);
  scene.setActing(null);
  return (async () => {
    scene.cry(event.side, true);
    await scene.wait(900);
    if (scene.dead) return;
    scene.sound('faint');
    fighter.hp = 0;
    scene.paint(event.side);
    await scene.wait(500);
    if (scene.dead) return;
    scene.tell([glyphNode('skull'), ' ', ...scene.mon(event.side, fighter.name), ' cae rendido.'], { side: event.side, cls: 'ko' });
    await scene.wait(700);
  })();
}

function playEnd(scene: CombatScene, event: BattleEvent): Played {
  const winner = event.winner ?? null;
  scene.setActing(null);
  if (event.reason === 'limit') scene.log('Se llegó al límite de turnos: gana quien conserva más vida.', 'weak');
  if (event.reason === 'forfeit' && winner !== null) scene.tell([glyphNode('flag'), ` ${scene.isYou(1 - winner) ? 'Te rendiste' : `${trainerShort(scene.view.sides[1 - winner].name)} se rindió`}.`], { cls: 'weak' });
  scene.tell([winner === null ? 'Empate.' : scene.isYou(winner) ? '¡Ganaste la batalla!' : `¡${scene.view.sides[winner].name} gana la batalla!`], { cls: 'win' });
  return (async () => {
    await scene.trainersReturn(winner);
    if (scene.dead) return;
    await scene.wait(600);
    if (scene.dead) return;
    scene.showResult(winner);
    await scene.wait(1500);
  })();
}

function playStatusChange(scene: CombatScene, event: BattleEvent): Played {
  const fighter = scene.activeOf(event.side);
  const position = scene.pos(event.side);
  if (event.t === 'status') {
    scene.sound('status', { status: event.status });
    fighter.status = event.status!;
    scene.paint(event.side);
    scene.tell([...scene.mon(event.side, fighter.name), ` ${STATUS_TEXT[event.status as MajorStatus]}.`], { side: event.side, sub: true, cls: 'weak' });
    return Promise.all([sleep(700), scene.arena.fx.status(event.status, scene.arena.spot(position))]);
  }
  fighter.status = null;
  scene.paint(event.side);
  scene.tell([...scene.mon(event.side, fighter.name), ` ${CURE_TEXT[event.status as MajorStatus] ?? 'se recupera'}.`], { side: event.side, sub: true });
  return Promise.all([sleep(800), scene.arena.fx.impact('fairy', scene.arena.spot(position))]);
}

function playCant(scene: CombatScene, event: BattleEvent): Played {
  if (event.reason === 'truant') return 0;
  const position = scene.pos(event.side);
  const spot = scene.arena.spot(position);
  scene.tell([...scene.mon(event.side, event.name), ` ${cantText(event)}`], { side: event.side, cls: event.reason === 'flinch' ? null : 'weak' });
  if (STATUS_INFO[event.reason as MajorStatus]) {
    scene.sound('status', { status: event.reason });
    return Promise.all([sleep(900), scene.arena.fx.status(event.reason, spot)]);
  }
  if (event.reason === 'attract') {
    scene.sound('condition', { kind: 'attract' });
    return Promise.all([sleep(900), scene.arena.fx.condition('attract', spot)]);
  }
  if (event.reason === 'flinch') {
    scene.arena.popNumber(position, '¡Retrocede!', 'status');
    scene.arena.flash(position, 'flinch', 500);
    return Promise.all([sleep(1000), scene.arena.fx.condition('flinch', spot)]);
  }
  return 900;
}

function playCondition(scene: CombatScene, event: BattleEvent): Played {
  const spot = scene.arena.spot(scene.pos(event.side));
  const fighter = scene.activeOf(event.side);
  switch (event.t) {
    case 'confused':
      scene.tell([...scene.mon(event.side, event.name), ' está confuso…'], { side: event.side, sub: true, cls: 'weak' });
      scene.sound('condition', { kind: 'confusion' });
      return Promise.all([sleep(800), scene.arena.fx.condition('confusion', spot)]);
    case 'infatuated':
      scene.tell([...scene.mon(event.side, event.name), ` está enamorado de ${event.by}.`], { side: event.side, sub: true, cls: 'weak' });
      scene.sound('condition', { kind: 'attract' });
      return Promise.all([sleep(800), scene.arena.fx.condition('attract', spot)]);
    case 'volatile':
      fighter.volatiles = { ...fighter.volatiles, [event.kind!]: event.kind === 'perish' ? 4 : event.kind === 'bound' ? event.move! : true };
      scene.paint(event.side);
      scene.tell([...scene.mon(event.side, event.name), ` ${VOLATILE[event.kind!]?.(event) ?? ''}`], { side: event.side, sub: true, cls: 'weak' });
      scene.sound('condition', { kind: event.kind });
      return Promise.all([sleep(900), scene.arena.fx.condition(event.kind, spot)]);
    case 'volatileEnd':
      if (fighter.volatiles) delete fighter.volatiles[event.kind!];
      scene.paint(event.side);
      scene.tell([...scene.mon(event.side, event.name), ` ${(VOLATILE_END[event.kind!] ?? VOLATILE_END.confusion)(event)}`], { side: event.side, sub: true });
      return 700;
    default:
      fighter.volatiles = { ...fighter.volatiles, perish: event.count! + 1 };
      scene.paint(event.side);
      scene.tell(['Canto mortal: a ', ...scene.mon(event.side, event.name), ` le quedan ${event.count}.`], { side: event.side, sub: true, cls: 'weak' });
      return Promise.all([sleep(800), scene.arena.fx.condition('perish', spot)]);
  }
}

function playField(scene: CombatScene, event: BattleEvent): Played {
  const view = scene.view;
  switch (event.t) {
    case 'weather':
      view.field = { ...view.field, weather: event.weather, weatherSuppressed: false };
      scene.paintField();
      scene.tell([WEATHER_START[event.weather!] ?? 'Cambia el clima.']);
      scene.sound('weather', { weather: event.weather, type: WEATHER_TYPE[event.weather!] });
      return Promise.all([sleep(900), scene.arena.fx.weather(event.weather, WEATHER_TYPE[event.weather!] ?? 'normal')]);
    case 'weatherEnd':
      view.field = { ...view.field, weather: null };
      scene.paintField();
      scene.tell(['El clima vuelve a la normalidad.'], { cls: 'weak' });
      return 700;
    case 'terrain':
      view.field = { ...view.field, terrain: event.terrain };
      scene.paintField();
      scene.tell([`Aparece un ${TERRAIN[event.terrain!]?.name ?? 'campo'}.`]);
      scene.sound('terrain', { terrain: event.terrain });
      return Promise.all([sleep(900), scene.arena.fx.terrain(event.terrain)]);
    case 'terrainEnd':
      view.field = { ...view.field, terrain: null };
      scene.paintField();
      scene.tell(['El campo vuelve a la normalidad.'], { cls: 'weak' });
      return 700;
    case 'fieldStart':
      view.field = { ...view.field, rooms: { ...(view.field.rooms || {}), [event.kind!]: true } };
      scene.paintField();
      scene.tell([ROOM[event.kind!]?.start ?? '']);
      return 900;
    default: {
      const rooms = { ...(view.field.rooms || {}) };
      delete rooms[event.kind!];
      view.field = { ...view.field, rooms };
      scene.paintField();
      scene.tell([ROOM[event.kind!]?.end ?? ''], { cls: 'weak' });
      return 700;
    }
  }
}

function playSide(scene: CombatScene, event: BattleEvent): Played {
  const side = scene.view.sides[event.side];
  const team = trainerShort(side.name);
  switch (event.t) {
    case 'screen':
      side.screens = { ...(side.screens || {}), [event.screen!]: event.turns! };
      scene.paint(event.side);
      scene.tell([`${SCREEN[event.screen as ScreenKind]} protege al equipo de ${team} contra ${SCREEN_GUARDS[event.screen as ScreenKind]}.`], { side: event.side });
      return 900;
    case 'screenEnd': {
      const rest = { ...(side.screens || {}) };
      delete rest[event.screen!];
      side.screens = rest;
      scene.paint(event.side);
      if (event.cause === 'broken') scene.arena.flash(scene.pos(event.side), 'hit', 700);
      scene.tell([(SCREEN_END[event.cause!] ?? SCREEN_END.time)(SCREEN[event.screen as ScreenKind], team)], { side: event.side, cls: event.cause === 'time' ? 'weak' : null });
      return 800;
    }
    case 'hazard':
      scene.tell([`Púas tóxicas rodean al equipo de ${team}.`], { side: event.side, cls: 'weak' });
      return 800;
    case 'hazardEnd':
      scene.tell([`Desaparecen las púas tóxicas del lado de ${team}.`], { side: event.side });
      return 700;
    case 'sideStart':
      if (HIDDEN_HAZARDS.includes(event.kind!)) side.hazards = { ...(side.hazards || {}), [event.kind!]: event.kind === 'spikes' ? event.layers! : true };
      else if (event.kind === 'wish') side.wish = true;
      else if (!ONE_TURN_GUARDS.includes(event.kind!)) side.conds = { ...(side.conds || {}), [event.kind!]: true };
      scene.paint(event.side);
      scene.tell([SIDE_COND[event.kind!]?.start(team, event) ?? ''], { side: event.side });
      return 900;
    case 'sideEnd':
      if (side.hazards && event.kind! in side.hazards) side.hazards = { ...side.hazards, [event.kind!]: event.kind === 'spikes' ? 0 : false };
      if (side.conds) delete side.conds[event.kind!];
      scene.paint(event.side);
      scene.tell([SIDE_COND[event.kind!]?.end?.(team) ?? ''], { side: event.side, cls: 'weak' });
      return 700;
    case 'teamCured':
      for (const member of side.team) if (member.hp > 0) member.status = null;
      scene.paint(event.side);
      scene.tell([`El equipo de ${team} se cura de sus problemas de estado.`], { side: event.side });
      return 900;
    default: {
      const member = side.team[event.index!];
      if (member) Object.assign(member, { hp: member.hpPercent ? Math.round((event.hp! / event.max!) * 100) : event.hp, status: null });
      scene.paint(event.side);
      scene.tell(['¡', h('b', null, event.name), ' vuelve a la vida!'], { side: event.side });
      return 1000;
    }
  }
}

function playFighterChange(scene: CombatScene, event: BattleEvent): Played {
  const fighter = scene.activeOf(event.side);
  switch (event.t) {
    case 'boost': {
      const [, word] = STAT[event.stat as BoostKey] ?? [event.stat, event.stat];
      const by = Number(event.by ?? 1);
      const up = by > 0;
      scene.sound(up ? 'up' : 'down');
      scene.arena.fx.stat(up, scene.arena.spot(scene.pos(event.side)));
      fighter.boosts = { ...fighter.boosts, [event.stat!]: event.stage };
      scene.paint(event.side);
      scene.tell([...scene.mon(event.side, fighter.name), ` ${up ? 'sube' : 'baja'} su ${word}${Math.abs(by) >= 2 ? ' mucho' : ''} `, h('span', { class: `stat-delta ${up ? 'up' : 'down'}` }, `${up ? '▲' : '▼'} ${signed(event.stage!)}`), '.'], { side: event.side, sub: true });
      return 900;
    }
    case 'boostsReset':
      fighter.boosts = Object.fromEntries(Object.keys(fighter.boosts || {}).map((key) => [key, 0]));
      scene.paint(event.side);
      scene.tell(['Se anulan los cambios de características de ', ...scene.mon(event.side, event.name), '.'], { side: event.side, sub: true });
      return 800;
    case 'boosts':
      fighter.boosts = { ...event.boosts };
      scene.paint(event.side);
      scene.tell(['Cambian las características de ', ...scene.mon(event.side, event.name), '.'], { side: event.side, sub: true });
      return 800;
    case 'stats':
      if (!fighter.hpPercent) fighter.stats = { ...event.stats! };
      scene.paint(event.side);
      scene.tell(['Cambian las stats de ', ...scene.mon(event.side, event.name), '.'], { side: event.side, sub: true });
      return 800;
    case 'ability': {
      if (event.look) {
        Object.assign(fighter, event.look);
        scene.paint(event.side);
      }
      if (event.info) fighter.abilityInfo = event.info;
      scene.arena.abilityPop(scene.pos(event.side), event.name ?? '', String(event.ability ?? ''));
      const note = event.note && ABILITY_NOTE[event.note] ? ` ${ABILITY_NOTE[event.note](event)}` : '';
      scene.tell([h('span', { class: 'ab-tag' }, String(event.ability ?? '')), ' de ', ...scene.mon(event.side, event.name), note ? `:${note}` : '.'], { side: event.side, sub: true });
      return note ? 1400 : 1200;
    }
    case 'abilityChange': {
      const ability = event.ability as BattleFighter['abilityInfo'];
      fighter.abilityInfo = ability;
      scene.paint(event.side);
      scene.tell([...scene.mon(event.side, fighter.name), ` ahora tiene la habilidad ${ability?.name ?? '—'}.`], { side: event.side, sub: true });
      return 800;
    }
    case 'types':
      fighter.types = event.types!;
      scene.paint(event.side);
      scene.tell([...scene.mon(event.side, fighter.name), ' ahora es de tipo ', typeChipsNode(event.types), '.'], { side: event.side, sub: true });
      return 800;
    case 'form':
      Object.assign(fighter, { stats: event.stats, types: event.types, hp: event.hp, ...(event.sprite ? { sprite: event.sprite } : {}) });
      scene.paint(event.side);
      return 700;
    case 'transform':
      Object.assign(fighter, { sprite: event.sprite, floats: event.floats, types: event.types, stats: event.stats, moves: event.moves, boosts: event.boosts });
      scene.paint(event.side);
      scene.tell([...scene.mon(event.side, fighter.name), ` se transforma en ${event.into}.`], { side: event.side, sub: true });
      return 1000;
    default: {
      scene.sound('heal');
      const before = fighter.hp;
      fighter.hp = event.hp!;
      scene.arena.popNumber(scene.pos(event.side), amountLabel(event, '+'), 'heal');
      const hpMs = scene.paint(event.side);
      scene.tell([...scene.mon(event.side, fighter.name), ` recupera ${amountText(event)} (${hpText(event, before)} → ${hpText(event, event.hp)}).`], { side: event.side, sub: true });
      return Math.max(1000, hpMs + 300);
    }
  }
}

function playNote(scene: CombatScene, event: BattleEvent): Played {
  const mon = () => scene.mon(event.side, event.name);
  const at = { side: event.side };
  switch (event.t) {
    case 'miss': {
      scene.sound('miss');
      const target = 1 - event.side;
      scene.tell(['falla: ', ...scene.mon(target, scene.activeOf(target).name), ' lo esquiva.'], { ...at, sub: true, cls: 'weak' });
      return 900;
    }
    case 'nothing':
      if (event.reason === 'splash') {
        scene.tell(['¡Pero no pasa nada!'], { ...at, sub: true, cls: 'weak' });
        return 800;
      }
      scene.tell(['¡pero falló!', event.reason ? h('small', { class: 'why' }, ` · ${NOTHING_WHY[event.reason]}`) : ''], { ...at, sub: true, cls: 'weak' });
      return event.reason ? 1100 : 800;
    case 'focus':
      scene.tell([...mon(), ` ${FOCUS_TEXT[event.key!] ?? 'se prepara…'}`], { ...at, sub: true });
      return 800;
    case 'dragged':
      scene.draggedSide = event.side;
      scene.tell(['¡', ...mon(), ' es arrastrado fuera del combate!'], { ...at, cls: 'weak' });
      return 800;
    case 'item':
      scene.tell([...mon(), event.usedUp ? ' usó su ' : ': ', h('span', { class: 'ab-tag' }, event.item), event.usedUp ? ' y se le acabó.' : '.'], { ...at, sub: true });
      return 900;
    case 'immune':
      scene.tell(['no afecta a ', ...scene.mon(event.side, scene.activeOf(event.side).name), '.'], { side: 1 - event.side, sub: true, cls: 'weak' });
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
      scene.tell([...mon(), event.kind === 'endure' ? ' se prepara para aguantar.' : ' se protege.'], { ...at, sub: true });
      return 700;
    case 'protectBroken':
      scene.tell(['¡Rompe la protección de ', ...mon(), '!'], { ...at, sub: true });
      return 700;
    case 'endured':
      scene.tell(['¡', ...mon(), ' aguantó el golpe!'], { ...at, sub: true });
      return 800;
    case 'futureStart':
      scene.tell([...mon(), ` prevé un ataque: ${event.move}.`], { ...at, sub: true });
      return 800;
    case 'wish':
      scene.tell([`¡Se cumple el deseo de ${event.name}!`], at);
      return 700;
    case 'healingWish':
      scene.tell([...mon(), event.kind === 'lunardance' ? ' recibe el baile lunar.' : ' recibe el deseo de cura.'], at);
      return 800;
    case 'stickyWeb':
      scene.tell([...mon(), ' queda atrapado en la red viscosa.'], { ...at, sub: true, cls: 'weak' });
      return 700;
    case 'destinyBond':
      scene.tell([`${event.from} se lleva consigo a `, ...mon(), '.'], { ...at, cls: 'weak' });
      return 900;
    case 'grudge':
      scene.tell(['Por el rencor, ', ...mon(), ` pierde todos los PP de ${event.move}.`], { ...at, cls: 'weak' });
      return 800;
    case 'pp':
      scene.tell([...mon(), ` pierde ${event.lost} PP de ${event.move}.`], { ...at, sub: true, cls: 'weak' });
      return 700;
    case 'learned':
      scene.tell([...mon(), ` aprende ${event.move}.`], { ...at, sub: true });
      return 800;
    case 'snatched':
      scene.tell(['¡', ...mon(), ` roba ${event.move}!`], at);
      return 800;
    case 'bounced':
      scene.tell(['¡', ...mon(), ` devuelve ${event.move}!`], at);
      return 800;
    case 'bide':
      scene.tell([...mon(), ' está aguantando.'], { ...at, sub: true });
      return 700;
    case 'magnitude':
      scene.tell([`¡Magnitud ${event.n}!`], { ...at, sub: true });
      return 600;
    default:
      return 0;
  }
}

const FIELD_EVENTS = new Set(['weather', 'weatherEnd', 'terrain', 'terrainEnd', 'fieldStart', 'fieldEnd']);
const SIDE_EVENTS = new Set(['screen', 'screenEnd', 'hazard', 'hazardEnd', 'sideStart', 'sideEnd', 'teamCured', 'revive']);
const FIGHTER_EVENTS = new Set(['boost', 'boostsReset', 'boosts', 'stats', 'ability', 'abilityChange', 'types', 'form', 'transform', 'heal']);
const CONDITION_EVENTS = new Set(['confused', 'infatuated', 'volatile', 'volatileEnd', 'perish']);

export function playEvent(scene: CombatScene, event: BattleEvent, lands = true): Played {
  switch (event.t) {
    case 'turn':
      scene.currentMove = null;
      scene.setActing(null);
      scene.setTurn(`Turno ${event.turn}`);
      scene.log(`Turno ${event.turn}`, 'turn');
      return 350;
    case 'move':
      return playMove(scene, event, lands);
    case 'damage': {
      scene.sound('hit', { eff: event.eff, crit: event.crit });
      const move = scene.currentMove;
      const hit = move && move.event.side === 1 - event.side ? ++move.hits : 0;
      if (hit > 0 && (move!.event.multihit || hit > 1)) return playHit(scene, event, hit);
      return showDamage(scene, event, 600);
    }
    case 'charging': {
      const position = scene.pos(event.side);
      const spot = scene.arena.spot(position);
      if (event.hidden) scene.arena.toggle(position, 'is-hidden-move', true);
      const text = CHARGE_TEXT[event.key!];
      scene.tell([...scene.capFirst(scene.mon(event.side, event.name)), text ? ` ${text}` : ` se prepara para usar ${event.move}…`], { side: event.side });
      scene.log([...scene.capFirst(scene.mon(event.side, event.name)), ` carga ${event.move}: atacará el próximo turno.`], 'weak');
      scene.sound('charge', { key: event.key, byPlayer: event.side === scene.mine });
      return Promise.all([sleep(1300), scene.arena.fx.charge(event.key, spot, scene.arena.spot(scene.pos(1 - event.side)))]);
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
      scene.tell([...scene.mon(event.side, event.name), ' vuelve con su entrenador.'], { side: event.side, sub: true });
      scene.sound('switch');
      return Promise.all([sleep(700), scene.arena.fx.recall(scene.arena.spot(scene.pos(event.side)))]);
    case 'protected':
      scene.sound('condition', { kind: 'protect' });
      scene.tell(['¡', ...scene.mon(event.side, event.name), ' se protegió!'], { side: event.side, sub: true, cls: 'weak' });
      return Promise.all([sleep(800), scene.arena.fx.condition('protect', scene.arena.spot(scene.pos(event.side)))]);
    case 'subDamage':
      scene.arena.flash(scene.pos(event.side), 'hit', 700);
      scene.tell(['El sustituto de ', ...scene.mon(event.side, event.name), ' recibe el golpe.'], { side: event.side, sub: true });
      return 800;
    case 'futureHit':
      scene.arena.flash(scene.pos(event.side), 'hit', 700);
      scene.tell(['¡', h('b', null, event.move), ' golpea a ', ...scene.mon(event.side, event.name), '!'], { side: event.side });
      return Promise.all([sleep(700), scene.arena.fx.move(FUTURE_SIGHT, scene.arena.spot(scene.pos(1 - event.side)), scene.arena.spot(scene.pos(event.side)))]);
    case 'courtChange': {
      const [left, right] = scene.view.sides;
      [left.hazards, right.hazards] = [right.hazards, left.hazards];
      [left.conds, right.conds] = [right.conds, left.conds];
      [left.screens, right.screens] = [right.screens, left.screens];
      [left.toxicSpikes, right.toxicSpikes] = [right.toxicSpikes, left.toxicSpikes];
      scene.paint(0);
      scene.paint(1);
      scene.tell(['Los dos equipos intercambian sus efectos de campo.']);
      return 900;
    }
    case 'end':
      return playEnd(scene, event);
  }
  if (FIELD_EVENTS.has(event.t)) return playField(scene, event);
  if (SIDE_EVENTS.has(event.t)) return playSide(scene, event);
  if (FIGHTER_EVENTS.has(event.t)) return playFighterChange(scene, event);
  if (CONDITION_EVENTS.has(event.t)) return playCondition(scene, event);
  return playNote(scene, event);
}
