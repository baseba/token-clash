import { creatureHTML, spritesLoaded } from '../shared/creature.js?v=dev';
import { TYPES, typeLabel, effectiveness } from '../shared/types.js?v=dev';
import { overworldSprite, preloadOverworlds } from './overworld.js?v=dev';
import { PARTY_LIMIT, PROFESSOR, PROFESSOR_LINES, RECRUIT_LINE, ROOMS, sceneMusic, STOP_PEOPLE, TWISTS } from '../shared/tower-cast.js?v=dev';
import { forkExits, preloadTiles, towerMap, ZONES } from './tower-map.js?v=dev';
import { fallBackToRaw, UPSTREAM, upstreamURLs } from '../shared/upstream.js?v=dev';
import { glyph } from './glyphs.js?v=dev';

const ls = {
  get: (k) => {
    try { return localStorage.getItem(k); } catch { return null; }
  },
  set: (k, v) => {
    try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {}
  },
};

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [prop, val] of Object.entries(v)) {
        if (prop.startsWith('--')) el.style.setProperty(prop, val);
        else el.style[prop] = val;
      }
    }
    else if (k === 'html') {
      el.innerHTML = v;
      if (!el.classList.contains('sub-doll')) el.querySelectorAll('.creature img').forEach(fitSprite);
    }
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MANIFEST_WAIT_MS = 1000;
function playClass(el, cls, ms = 600) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ms);
}
const SPRITE_CANVAS = 96;

function typeChip(t) {
  if (!t) return null;
  const c = TYPES[t];
  return h('span', { class: 'el', style: { background: c ? c.color : '#9099a1' } }, typeLabel(t));
}
function typeChips(types) {
  return h('span', { class: 'els' }, ...(types || []).map(typeChip));
}
const shinyName = (f, name = f.name) => (f.shiny ? [glyph('sparkle', { label: 'Shiny' }), ' ', name] : [name]);
const GENDER = { male: { sym: '♂', name: 'Macho' }, female: { sym: '♀', name: 'Hembra' } };
const genderMark = (g) => (GENDER[g] ? h('span', { class: `gender ${g}`, 'data-tip': GENDER[g].name, 'aria-label': GENDER[g].name }, GENDER[g].sym) : null);
const STAT = { atk: ['ATQ', 'ataque'], def: ['DEF', 'defensa'], satk: ['AT.E', 'ataque especial'], sdef: ['DF.E', 'defensa especial'], spd: ['VEL', 'velocidad'], acc: ['PRE', 'precisión'], eva: ['EVA', 'evasión'] };
const CATEGORY = { physical: 'Físico', special: 'Especial', status: 'Estado' };
const INFLICT = { brn: 'quemar', par: 'paralizar', psn: 'envenenar', tox: 'envenenar gravemente', frz: 'congelar', slp: 'dormir' };
const STAT_THE = { atk: 'el ataque', def: 'la defensa', satk: 'el ataque especial', sdef: 'la defensa especial', spd: 'la velocidad', acc: 'la precisión', eva: 'la evasión' };

const RESOLVED_MOVES = { 'hidden-power': 'el tipo cambia según la naturaleza', 'revelation-dance': 'su primer tipo', return: 'con amistad al máximo', frustration: 'con amistad al máximo' };
function moveDesc(m) {
  const key = m.key ?? m.id;
  if (key === 'nature-power') return 'Sin campo activo usa Triataque: ataque especial de tipo Normal, 80 de poder, con 20% de paralizar, quemar o congelar. Con un campo, usa el ataque de ese campo.';
  if (!RESOLVED_MOVES[key]) return m.desc;
  const extra = moveEffects({ ...m, kind: 'attack' }).join(' ');
  return `Ataque ${m.category === 'physical' ? 'físico' : 'especial'} de tipo ${typeLabel(m.type)}, ${m.power} de poder (${RESOLVED_MOVES[key]}).${extra ? ` ${extra}` : ''}`;
}

function moveEffects(m) {
  const out = [];
  if (m.kind && m.kind !== 'attack') out.push(m.desc);
  if (m.priority > 0) out.push('Ataca primero.');
  if (m.contact) out.push('Hace contacto.');
  if (m.multihit) out.push('Golpea de 2 a 5 veces.');
  if (m.crit) out.push('Alta probabilidad de golpe crítico.');
  for (const s of m.secondary || []) {
    if (s.status) out.push(`${s.chance}% de ${INFLICT[s.status]}.`);
    if (s.flinch) out.push(`${s.chance}% de hacer retroceder (solo si golpea antes que el rival).`);
    if (s.confuse) out.push(`${s.chance}% de confundir.`);
    for (const k of Object.keys(s.boosts || {})) out.push(`${s.chance}% de bajar ${STAT_THE[k]} del rival.`);
    if (s.self) out.push(`${s.chance}% de subir su ${Object.keys(s.self).map((k) => STAT[k][1]).join(', ')}.`);
  }
  for (const [k, v] of Object.entries(m.self || {})) out.push(`${v < 0 ? 'Baja' : 'Sube'} su ${STAT[k][1]}${Math.abs(v) > 1 ? ` ${Math.abs(v)} niveles` : ''}.`);
  if (m.recoil) out.push('El usuario recibe 1/3 del daño como retroceso.');
  if (m.drain) out.push(`Recupera el ${Math.round(m.drain * 100)}% del daño causado.`);
  if (m.key === 'attract') out.push('Solo funciona entre un macho y una hembra.');
  if (m.breaksScreens) out.push('Rompe Reflejo, Pantalla de Luz y Velo Aurora antes de golpear.');
  return out;
}

function abilityChip(info) {
  if (!info) return null;
  return h('span', { class: `ability${info.inert ? ' inert' : ''}`, tabindex: 0, 'data-tip': info.desc, 'data-tip-note': info.inert || null }, info.name);
}

const trainerURL = (key) => `/trainers/${key}.png?v=dev`;
function trainerImg(key, cls = '') {
  return h('img', { class: `trainer-img${cls ? ` ${cls}` : ''}`, src: trainerURL(key), alt: '', draggable: 'false', loading: 'lazy' });
}
function avatarPic(key, size = 'sm', frame = null) {
  if (!key) return null;
  const face = faceOf(key);
  const style = face ? { '--fx': String(face.fx), '--fy': String(face.fy), '--zoom': String(face.zoom) } : null;
  return h('span', { class: `avatar avatar-${size}${face ? ' has-face' : ''}${frame ? ` ring-${frame}` : ''}`, style, 'aria-hidden': 'true' }, h('span', { class: 'avatar-clip' }, trainerImg(key)));
}

let routeSeq = 0;
let loadedPath = null;
const currentURL = () => location.pathname + location.search + location.hash;
let shownPath = currentURL();
const stale = (seq) => seq !== routeSeq;

let navigateTo = null;
let api = null;
let toast = null;
let music = null;
let me = null;
let loadMe = null;
let faceOf = null;
let loadingTextFor = null;
let loadSprites = null;
let $app = null;
let appSwap = null;
let firstPaint = null;

export function connectShell(shell) {
  ({ navigate: navigateTo, api, toast, music, faceOf, loadingTextFor, loadSprites, app: $app } = shell);
  ({ me, loadMe } = shell.session);
  appSwap = smoothContainer($app);
  const manifests = Promise.all([loadSprites(), shell.facesLoaded]);
  firstPaint = Promise.race([manifests, sleep(MANIFEST_WAIT_MS)]);
}

function nav(path) {
  if (path === currentURL()) {
    if (!mounted) {
      window.scrollTo(0, 0);
      return;
    }
    scrollOnSwap = true;
    return route();
  }
  navigateTo(path, { scroll: true });
}

function redirectTo(path) {
  navigateTo(path, { replace: true });
}

const PAGE_SWAP_MS = 240;
const LOADER_DELAY_MS = 350;
const isLoader = (nodes) => nodes.length === 1 && nodes[0] instanceof Element && nodes[0].classList.contains('loading-screen');

function smoothContainer(el) {
  const replace = el.replaceChildren.bind(el);
  let armed = false;
  let onSwap = null;
  let loaderTimer = null;
  let ghost = null;
  let release = null;
  let shown = [];
  let attached = false;
  el.classList.add('smooth-host');
  const showsLoader = () => Boolean(el.querySelector(':scope > .loading-screen'));

  function crossfade(nodes) {
    ghost?.remove();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !el.childNodes.length) return show(nodes);
    clearTimeout(release);
    el.style.minHeight = `${el.offsetHeight}px`;
    const leaving = h('div', { class: 'page-ghost', 'aria-hidden': 'true', inert: true, style: { padding: getComputedStyle(el).padding } });
    leaving.append(...[...el.childNodes].map((node) => node.cloneNode(true)));
    show(nodes);
    el.append(leaving);
    ghost = leaving;
    playClass(el, 'page-swap', PAGE_SWAP_MS);
    setTimeout(() => leaving.remove(), PAGE_SWAP_MS);
    release = setTimeout(() => (el.style.minHeight = ''), PAGE_SWAP_MS);
  }

  function show(nodes) {
    shown = nodes;
    replace(...nodes);
  }

  el.replaceChildren = (...nodes) => {
    if (!attached) return;
    clearTimeout(loaderTimer);
    if (isLoader(nodes) && armed && el.childNodes.length && !showsLoader()) {
      loaderTimer = setTimeout(() => crossfade(nodes), LOADER_DELAY_MS);
      return;
    }
    if (!armed) {
      ghost?.remove();
      return show(nodes);
    }
    if (!isLoader(nodes)) {
      armed = false;
      onSwap?.();
      onSwap = null;
    }
    crossfade(nodes);
  };

  return {
    arm(after = null) {
      armed = true;
      onSwap = after;
    },
    attach() {
      attached = true;
    },
    detach() {
      attached = false;
      armed = false;
      onSwap = null;
      clearTimeout(loaderTimer);
      clearTimeout(release);
      ghost?.remove();
      el.style.minHeight = '';
      for (const node of shown) node.remove();
      shown = [];
    },
  };
}

let scrollOnSwap = false;

function loadingScreen(text = 'Cargando…', { compact = false } = {}) {
  return h('div', { class: `loading-screen${compact ? ' compact' : ''}`, role: 'status', 'aria-live': 'polite' },
    h('span', { class: 'loading-ball' }, h('img', { src: '/icons/token-ball.svg?v=dev', alt: '', draggable: 'false' })),
    h('p', { class: 'loading-text' }, text),
  );
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a || a.origin !== location.origin || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  nav(a.pathname + a.search + a.hash);
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) route();
});

const spriteSizes = new Map();
function fitSprite(img) {
  const size = spriteSizes.get(img.getAttribute('src'));
  if (!size) return;
  img.classList.toggle('native', size.native);
  img.style.width = size.width;
  img.style.height = size.height;
}
document.addEventListener(
  'load',
  (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.closest('.creature') || img.closest('.spot')) return;
    const native = img.naturalWidth !== SPRITE_CANVAS || img.naturalHeight !== SPRITE_CANVAS;
    spriteSizes.set(img.getAttribute('src'), {
      native,
      width: native ? `${(img.naturalWidth / SPRITE_CANVAS) * 100}%` : '',
      height: native ? `${(img.naturalHeight / SPRITE_CANVAS) * 100}%` : '',
    });
    fitSprite(img);
  },
  true,
);

let spritesRetry = null;
function retrySprites() {
  if (spritesLoaded() || spritesRetry) return;
  spritesRetry = loadSprites()
    .finally(() => (spritesRetry = null))
    .then(() => spritesLoaded() && route(), () => {});
}

let mounted = false;

function route() {
  if (!mounted) return;
  retrySprites();
  shownPath = currentURL();
  appSwap.arm(() => {
    if (scrollOnSwap) window.scrollTo(0, 0);
    scrollOnSwap = false;
  });
  if (location.pathname !== loadedPath) $app.replaceChildren(loadingScreen(loadingTextFor(location.pathname)));
  loadedPath = location.pathname;
  const seq = ++routeSeq;
  if (location.pathname === '/torre') return towerPage(seq);
  redirectTo('/');
}
const FLOOR_KIND = {
  trainer: { label: 'Ruta', icon: 'swords' },
  gym: { label: 'Gimnasio', icon: 'shield' },
  elite: { label: 'Alto Mando', icon: 'star' },
  champion: { label: 'Campeón', icon: 'crown' },
};
const TIER_LABEL = { common: 'Común', rare: 'Rara', epic: 'Épica' };
const VITAMINS = { hp: 'hp_up', atk: 'protein', def: 'iron', satk: 'calcium', sdef: 'zinc', spd: 'carbos' };
const WINGS = { hp: 'health-wing', atk: 'muscle-wing', def: 'resist-wing', satk: 'genius-wing', sdef: 'clever-wing', spd: 'swift-wing' };
const WING_NAMES = { hp: 'Vigor', atk: 'Músculo', def: 'Aguante', satk: 'Intelecto', sdef: 'Mente', spd: 'Ímpetu' };
const MOVE_REWARDS = ['tm', 'tutor', 'eggMove', 'powerTm', 'mushroom', 'memory', 'gem', 'supportTm', 'quickClaw', 'teraShard'];
const PARTY_REWARDS = ['egg', 'goldenEgg', 'feather', 'expShare', 'candyJar'];
const PARTY_CTA = { egg: 'Abrir el huevo', goldenEgg: 'Abrir el huevo', feather: 'Usarla en todo el equipo', expShare: 'Repartir la experiencia', candyJar: 'Repartir los caramelos' };
const NATURE_MINTS = { adamant: 'mint_atk', jolly: 'mint_spd', modest: 'mint_spatk', timid: 'mint_spd' };
const ATTACK_STAT = { physical: ['atk', 'Ataque'], special: ['satk', 'At. Esp.'] };
const lengthLabel = (length) => (length ? `${length} pisos` : 'Infinita');
const itemURL = (name) => (name.startsWith('pokeapi:') ? upstreamURLs(UPSTREAM.sprites, `sprites/items/${name.slice(8)}.png`)[0] : upstreamURLs(UPSTREAM.pokerogue, `images/items/${name}.png`)[0]);
const itemImg = (name) => h('img', { class: 'tw-item', src: itemURL(name), alt: '', draggable: 'false' });
const REWARD_INFO = {
  candy: { name: (r) => `Caramelo Raro ×${r.levels}`, icon: () => 'rare_candy', text: (r) => `Sube ${r.levels} niveles, sin pasar el tope del piso. Puede evolucionar y aprender movimientos.` },
  expCandy: { name: (r) => (r.levels > 1 ? `Caramelo Exp. ×${r.levels}` : 'Caramelo Exp.'), icon: () => 'rarer_candy', text: (r) => `Sube ${r.levels > 1 ? `${r.levels} niveles` : '1 nivel'} a quien esté bajo el tope del piso.` },
  vitamin: { name: (r) => `Vitamina · ${STAT_NAME[r.stat] ?? r.stat}`, icon: (r) => VITAMINS[r.stat] ?? 'protein', text: (r) => `Suma 64 EVs de ${STAT_NAME[r.stat] ?? r.stat} (máximo 252 por stat y 510 en total). Cada 4 EVs es +1 en el stat a nivel 100.` },
  tm: { name: (r) => `MT · ${r.moveInfo.name}`, icon: (r) => `tm_${r.moveInfo.type ?? 'normal'}`, text: () => 'Queda en su lista de movimientos; lo equipas cuando quieras.' },
  tutor: { name: (r) => `Tutor · ${r.moveInfo.name}`, icon: () => 'elixir', text: () => 'Un movimiento de tutor. Queda en su lista; lo equipas cuando quieras.' },
  eggMove: { name: (r) => `Mov. Huevo · ${r.moveInfo.name}`, icon: () => 'rare_egg', text: () => 'Un movimiento que solo se hereda criando. Queda en su lista; lo equipas cuando quieras.' },
  powerTm: { name: (r) => `MT Poderosa · ${r.moveInfo.name}`, icon: (r) => `tm_${r.moveInfo.type ?? 'normal'}`, text: () => 'Una de las máquinas más fuertes (poder 90 o más). Queda en su lista; la equipas cuando quieras.' },
  mushroom: { name: (r) => `Seta Memoria · ${r.moveInfo.name}`, icon: () => 'big_mushroom', text: () => 'Aprende ya un movimiento que aprendería por nivel en los próximos 10 niveles.' },
  memory: { name: (r) => `Memoria ${typeLabel(r.moveInfo.type)} · ${r.moveInfo.name}`, icon: (r) => `${r.moveInfo.type ?? 'normal'}_memory`, text: () => 'Un ataque de otro tipo que el suyo, para cubrir sus debilidades. Queda en su lista; lo equipas cuando quieras.' },
  gem: { name: (r) => `Gema ${typeLabel(r.moveInfo.type)} · ${r.moveInfo.name}`, icon: (r) => `${r.moveInfo.type ?? 'normal'}_gem`, text: () => 'Un ataque ligero (poder 75 o menos) de otro tipo que el suyo. Queda en su lista; lo equipas cuando quieras.' },
  supportTm: { name: (r) => `MT de Apoyo · ${r.moveInfo.name}`, icon: (r) => `tm_${r.moveInfo.type ?? 'normal'}`, text: () => 'Un movimiento de estado: sube stats, cura, protege o altera al rival. Queda en su lista; lo equipas cuando quieras.' },
  quickClaw: { name: (r) => `Garra Rápida · ${r.moveInfo.name}`, icon: () => 'quick_claw', text: () => 'Un ataque con prioridad: golpea antes que el rival. Queda en su lista; lo equipas cuando quieras.' },
  teraShard: { name: (r) => `Teralito ${typeLabel(r.moveInfo.type)} · ${r.moveInfo.name}`, icon: (r) => `${r.moveInfo.type ?? 'normal'}_tera_shard`, text: () => 'El ataque más fuerte de su propio tipo (poder 80 o más). Queda en su lista; lo equipas cuando quieras.' },
  weights: { name: () => 'Pesas de Entrenamiento', icon: () => 'muscle_band', text: () => 'Sube 8 puntos cada uno de sus IVs, hasta 31.' },
  idealMint: { name: () => 'Menta Ideal', icon: (r) => NATURE_MINTS[Object.values(r.natures ?? {})[0]] ?? 'mint_atk', text: () => 'Le da la mejor naturaleza para sus stats: sube su ataque más fuerte o su Velocidad y baja el ataque que no usa.' },
  expShare: { name: (r) => (r.levels > 1 ? `Repartir Exp. ×${r.levels}` : 'Repartir Exp.'), icon: () => 'exp_share', text: (r) => `Sube ${r.levels > 1 ? `${r.levels} niveles` : '1 nivel'} a todos los que estén bajo el tope del piso.` },
  candyJar: { name: (r) => `Tarro de Caramelos ×${r.levels}`, icon: () => 'candy_jar', text: (r) => `Sube ${r.levels} niveles a todos los que estén bajo el tope del piso.` },
  machoBrace: { name: () => 'Brazal Firme', icon: () => 'macho_brace', text: () => 'Suma 32 EVs en cada uno de sus seis stats (máximo 252 por stat y 510 en total).' },
  vitaminBag: { name: () => 'Bolsa de Vitaminas', icon: () => 'berry_pouch', text: () => 'Suma 64 EVs en su ataque más fuerte y 64 en Velocidad.' },
  commonItem: { name: (r) => r.itemInfo?.name ?? 'Objeto', icon: (r) => `pokeapi:${r.item}`, text: (r) => `${r.itemInfo?.desc ?? ''} Se equipa: un Pokémon lleva un objeto a la vez.` },
  rareItem: { name: (r) => r.itemInfo?.name ?? 'Objeto', icon: (r) => `pokeapi:${r.item}`, text: (r) => `${r.itemInfo?.desc ?? ''} Se equipa: un Pokémon lleva un objeto a la vez.` },
  epicItem: { name: (r) => r.itemInfo?.name ?? 'Objeto', icon: (r) => `pokeapi:${r.item}`, text: (r) => `${r.itemInfo?.desc ?? ''} Se equipa: un Pokémon lleva un objeto a la vez.` },
  shinyCharm: { name: () => 'Amuleto Iris', icon: () => 'shiny_charm', text: () => 'Lo vuelve shiny por el resto de la subida. Solo cambia cómo se ve.' },
  linkingCord: { name: () => 'Cordón Unión', icon: () => 'linking_cord', text: () => 'Evoluciona ya a quien evoluciona por nivel y está a 5 niveles o menos de hacerlo.' },
  goldenEgg: { name: () => 'Huevo Dorado', icon: () => 'golden_egg', text: () => 'Trae a un Pokémon más de tu colección para reclutar, al nivel de tu mejor Pokémon.' },
  feather: { name: (r) => `Pluma ${WING_NAMES[r.stat] ?? ''}`.trim(), icon: (r) => `pokeapi:${WINGS[r.stat] ?? 'health-wing'}`, text: (r) => `Suma 24 EVs de ${STAT_NAME[r.stat] ?? r.stat} a todo tu equipo.` },
  mint: { name: () => 'Menta', icon: () => 'mint_neutral', text: () => 'Cambia la naturaleza: un stat sube 10 % y otro baja 10 %.' },
  capsule: { name: () => 'Cápsula Habilidad', icon: () => 'ability_capsule', text: () => 'Desbloquea otra habilidad normal de su especie. Luego las alternas entre pisos.' },
  patch: { name: () => 'Parche Habilidad', icon: () => 'ability_charm', text: () => 'Desbloquea la habilidad oculta de su especie.' },
  stone: { name: () => 'Piedra Evolutiva', icon: () => 'dawn_stone', text: () => 'Evoluciona ya a quien evoluciona por piedra, intercambio o amistad, si está a 6 niveles o menos de su nivel justo.' },
  bottleCap: { name: (r) => `Chapa · ${STAT_NAME[r.stat] ?? r.stat}`, icon: () => 'pokeapi:bottle-cap', text: (r) => `Lleva al máximo (31) el IV de ${STAT_NAME[r.stat] ?? r.stat}, como el entrenamiento extremo de los juegos.` },
  goldCap: { name: () => 'Chapa Dorada', icon: () => 'pokeapi:gold-bottle-cap', text: () => 'Lleva al máximo (31) sus seis IVs.' },
  egg: { name: () => 'Huevo Suerte', icon: () => 'lucky_egg', text: () => 'Trae a un Pokémon más de tu colección para reclutar.' },
};

const playerOverworld = () => me()?.avatar || 'player_m';
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isDesk = () => matchMedia('(min-width: 900px)').matches;
const sessionFlag = {
  get: (key) => { try { return sessionStorage.getItem(key); } catch { return null; } },
  set: (key) => { try { sessionStorage.setItem(key, '1'); } catch {} },
};

function towerDialog(title, ...body) {
  const dlg = h('dialog', { class: 'info-dlg tw-dlg', 'aria-label': title ?? body.find((node) => node?.querySelector?.('h2'))?.querySelector('h2')?.textContent ?? '', onclick: (e) => e.target === e.currentTarget && dlg.close(), onclose: () => dlg.remove() },
    h('div', { class: 'tw-dlg-body' },
      h('span', { class: 'tw-grab', 'aria-hidden': 'true' }),
      title
        ? h('div', { class: 'tw-dlg-head' }, h('h2', null, title), h('button', { type: 'button', class: 'info-close', 'aria-label': 'Cerrar', onclick: () => dlg.close() }, '×'))
        : h('button', { type: 'button', class: 'info-close tw-float-close', 'aria-label': 'Cerrar', onclick: () => dlg.close() }, '×'),
      ...body));
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

async function towerCall(btn, path, { method = 'POST', body, render = true } = {}) {
  if (btn) btn.disabled = true;
  try {
    const res = await api(path, { method, body });
    if (res.run) towerData = res.run.status === 'abandoned' ? { ...towerData, run: null, last: res.run } : { ...towerData, run: res.run };
    if (render && res.run && location.pathname === '/torre') renderTower(towerData);
    return res;
  } catch (e) {
    toast(e.message);
    if (btn?.isConnected) btn.disabled = false;
    return null;
  }
}

function sayBox(speaker, text, { mini = null } = {}) {
  const words = h('span', { class: 'tw-say-text' });
  const box = h('div', { class: 'tw-say', role: 'status' }, mini ? overworldSprite(mini, { facing: 'down', scale: 1, cls: 'tw-say-mini' }) : null, h('div', null, speaker ? h('span', { class: 'tw-speaker' }, speaker) : null, words));
  let timer = null;
  box.done = new Promise((resolve) => {
    const finish = () => {
      clearInterval(timer);
      words.textContent = text;
      box.classList.add('done');
      resolve();
    };
    box.addEventListener('click', finish);
    if (reducedMotion()) return finish();
    let shown = 0;
    timer = setInterval(() => {
      shown += 2;
      words.textContent = text.slice(0, shown);
      if (shown >= text.length) finish();
    }, 26);
  });
  return box;
}

let towerData = null;
async function towerPage(seq) {
  document.title = 'Torre · Token Clash';
  preloadTiles();
  await loadMe();
  if (stale(seq)) return;
  if (!me()) return;
  try {
    towerData = await api('/api/tower');
  } catch (e) {
    if (stale(seq)) return;
    $app.replaceChildren(h('div', { class: 'card banner' }, h('h2', null, 'No pude abrir la torre'), h('p', { class: 'muted' }, e.message)));
    return;
  }
  if (stale(seq)) return;
  renderTower(towerData);
}

function renderTower(data) {
  towerData = data;
  const run = data.run;
  if (!run) return towerSetup(data);
  music.play(`track:${run.status === 'drafting' ? 'laboratory' : sceneMusic(run.current.scene)}`);
  if (run.status === 'drafting') return towerLab(run);
  if (run.status === 'resting' && !sessionFlag.get(resultKey(run))) return towerResults(run);
  return towerClimb(run);
}

function expBar(mon, { cap = mon.atCap } = {}) {
  const span = Math.max(1, mon.exp.to - mon.exp.from);
  const pct = cap ? 100 : Math.max(0, Math.min(100, ((mon.exp.now - mon.exp.from) / span) * 100));
  return h('div', { class: `tw-exp${cap ? ' cap' : ''}`, 'aria-label': cap ? 'En el tope del piso' : `Experiencia ${Math.round(pct)}%` }, h('i', { style: { width: `${pct}%` } }));
}

function infoStats(mon, after = null) {
  return h('div', { class: 'info-stats' }, STAT_ROWS.map(([label, key]) => {
    const now = mon.stats[key];
    const next = after?.stats?.[key] ?? now;
    const change = next > now ? 'up' : next < now ? 'down' : null;
    const nature = after?.natureInfo ?? mon.natureInfo;
    const natureCls = nature?.up === key ? 'nat-up' : nature?.down === key ? 'nat-down' : null;
    return h('span', { class: [change, natureCls].filter(Boolean).join(' ') || null, tabindex: 0, 'data-tip': mon.speciesBase ? statBreakdown(key, mon.speciesBase[key], mon.evs?.[key] ?? 0, mon.natureInfo) : null },
      h('b', null, next !== now ? `${now}→${next}` : now),
      h('span', { class: 'stat-name' }, label, natureMark(after ?? mon, key)),
      evGain(mon, key));
  }));
}

function evoLine(line, current = null) {
  if (!line || line.length < 2) return null;
  return h('div', { class: 'tw-evo-line', 'aria-label': 'Línea evolutiva' }, line.flatMap((step, i) => [
    i ? h('small', null, step.level ? `Nv ${step.level}` : '→') : null,
    h('span', { class: `tw-evo-step${step.id === current ? ' here' : ''}`, 'data-tip': step.name, html: creatureHTML({ sprite: step.sprite, rarity: 'common' }) }),
  ]));
}

function towerInfoCard(mon, { cap = null, line = mon.line, moves = true, ability = true, extra = null } = {}) {
  return h('div', { class: 'info-card tw-info-card' },
    h('header', null,
      h('div', { class: 'info-sprite', html: creatureHTML(mon) }),
      h('div', null,
        h('h2', null, ...shinyName(mon), ' ', genderMark(mon.gender) ?? ''),
        h('p', { class: 'muted small' }, `Nv ${mon.level}${cap ? ` · tope del piso ${cap}` : ''}`),
        typeChips(mon.types ?? []),
        mon.exp ? expBar(mon) : null)),
    mon.speciesBase ? h('section', null, h('div', { class: 'stats-head' }, h('h3', null, 'Características'), natureTag(mon)), infoStats(mon)) : null,
    ability && mon.abilityInfo ? h('section', null, h('h3', null, 'Habilidad'), h('p', null, abilityChip(mon.abilityInfo)), h('p', { class: 'small' }, mon.abilityInfo.desc)) : null,
    moves ? h('section', null, h('h3', null, 'Movimientos'), h('ul', { class: 'info-moves' }, mon.moves.map((move) => h('li', null, ...moveDetails(move))))) : null,
    extra,
    line?.length > 1 ? h('section', null, h('h3', null, 'Evolución'), evoLine(line, mon.speciesId)) : null);
}

const upcomingFoes = (run) => (run.status === 'climbing' && run.room && run.current?.foe && run.current.types?.length ? [{ name: `${run.current.foe.title} ${run.current.foe.name}`, types: run.current.types }] : []);

function towerPrepInfo(run, mon, { line = mon.line, action = () => null } = {}) {
  const dlg = h('dialog', { class: 'info-dlg', 'aria-label': mon.name, onclick: (e) => e.target === e.currentTarget && dlg.close(), onclose: () => dlg.remove() });
  const paint = () => {
    const foes = upcomingFoes(run);
    const card = prepInfoCard(mon, { own: true, foes, close: () => dlg.close(), action: action(dlg, paint) });
    if (!foes.length) card.querySelector('.prep-matchup')?.replaceWith(typeDefense(mon));
    card.querySelector('header h2')?.after(h('p', { class: 'muted small' }, `Nv ${mon.level} · tope del piso ${run.cap}`));
    const evo = line?.length > 1 ? h('section', null, h('h3', null, 'Evolución'), evoLine(line, mon.speciesId)) : null;
    if (evo) card.insertBefore(evo, card.querySelector('.prep-info-action'));
    dlg.replaceChildren(card);
  };
  paint();
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

function typeDefense(mon) {
  const rows = Object.keys(TYPES).map((type) => [type, effectiveness(type, mon.types ?? [])]);
  const list = (test) => rows.filter(([, times]) => test(times)).sort((a, b) => b[1] - a[1]).map(([type, times]) => h('span', { class: 'tw-def' }, typeChip(type), times >= 4 ? h('small', null, '×4') : times === 0 ? h('small', null, '×0') : null));
  const weak = list((times) => times >= 2);
  const strong = list((times) => times < 1);
  return h('section', { class: 'prep-matchup tw-defense' },
    h('p', null, h('span', { class: 'tag-weak' }, glyph('shield'), ' Débil ante '), ...(weak.length ? weak : [h('span', { class: 'muted' }, 'nada')])),
    h('p', null, h('span', { class: 'tag-strong' }, glyph('shield'), ' Resiste '), ...(strong.length ? strong : [h('span', { class: 'muted' }, 'nada')])));
}

const moveBlock = (move, { fresh = false } = {}) => h('ul', { class: 'info-moves' }, h('li', { class: fresh ? 'mv-new' : null }, ...moveDetails(move)));

function partyCell(mon, { selected = false, order = null, onclick, label }) {
  return h('div', {
    class: `party-cell${selected ? ' selected' : ''}`, role: 'button', tabindex: 0, 'aria-pressed': String(selected), 'aria-label': label ?? mon.name,
    onclick,
    onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onclick(); } },
  },
  order ? h('span', { class: 'slot-num' }, order) : null,
  ballFrame(mon),
  h('div', { class: 'name-plate' }, h('b', null, ...shinyName(mon), genderMark(mon.gender)), h('small', null, `Nv ${mon.level}`), typeChips(mon.types ?? [])));
}

function teamStrip(run) {
  return h('button', { type: 'button', class: 'tw-strip', 'aria-label': 'Ver tu equipo', onclick: () => teamSheet(run) },
    Array.from({ length: PARTY_LIMIT }, (_, i) => {
      const mon = run.party[i];
      return h('span', { class: 'tw-strip-slot' }, ballFrame(mon ?? null, { size: 'sm' }), mon ? h('small', { class: mon.atCap ? 'cap' : null }, `Nv ${mon.level}`) : h('small', null, ' '));
    }));
}

function teamRows(run, { growth = null } = {}) {
  return h('div', { class: 'tw-rows' }, run.party.map((mon) => {
    const g = growth?.find((entry) => entry.uid === mon.uid);
    const gained = g ? g.toLevel - g.fromLevel : 0;
    return h('button', { type: 'button', class: 'tw-row', onclick: () => monEditor(run, mon) },
      h('span', { html: creatureHTML(mon) }),
      h('span', { class: 'tw-row-text' }, h('b', null, mon.name, ' ', h('small', null, g && gained ? `Nv ${g.fromLevel} → ${g.toLevel}` : `Nv ${mon.level}`)), expBar(mon)),
      mon.item ? h('span', { class: 'tw-held', 'data-tip': `${mon.item.name}: ${mon.item.desc}` }, itemImg(`pokeapi:${mon.item.key}`)) : null,
      g ? h('small', { class: mon.atCap ? 'tw-up cap' : 'tw-up' }, mon.atCap ? 'Tope' : gained ? `+${gained}` : '') : glyph('pencil'));
  }));
}

function teamSheet(run) {
  return towerDialog('Tu equipo', teamRows(run), h('p', { class: 'nb-note' }, `En cada pelea eliges ${BATTLE_SIZE}. Toca uno para cambiar sus movimientos o su habilidad. Tope de nivel en este piso: ${run.cap}.`));
}

function floorLabel(step) {
  if (!step.known) return step.kind === 'trainer' ? '?' : FLOOR_KIND[step.kind].label;
  return step.kind !== 'trainer' ? `${FLOOR_KIND[step.kind].label} · ${step.foe?.name ?? ''}` : step.foe ? `${step.foe.title} ${step.foe.name}` : 'Ruta';
}

function towerFloors(run, { ahead = Infinity } = {}) {
  return h('div', { class: 'tw-floors' }, run.trail.filter((step) => step.number >= run.floor - 1 && step.number < run.floor + ahead).map((step) => {
    const state = step.number < run.floor ? 'is-done' : step.number === run.floor && run.status !== 'resting' ? 'is-here' : '';
    return h('div', { class: `tw-floor ${state}${step.known ? '' : ' unknown'}` },
      step.known && step.foe ? overworldSprite(step.foe.key, { facing: 'down', scale: 1 }) : glyph(step.known || step.kind !== 'trainer' ? FLOOR_KIND[step.kind].icon : 'question'),
      h('span', null, `Piso ${step.number} · ${floorLabel(step)}`),
      h('small', null, state === 'is-done' ? '✓' : state === 'is-here' ? 'Ahora' : ''));
  }));
}

function floorPill(run, { button = true } = {}) {
  const text = run.status === 'resting' ? `Piso ${run.floor - 1} ✓` : `Piso ${run.floor}${run.length ? ` de ${run.length}` : ''}`;
  if (!button) return h('span', { class: 'tw-floor-pill' }, glyph('flag'), text);
  return h('button', { type: 'button', class: 'tw-floor-pill', onclick: () => towerDialog('La torre', towerFloors(run), h('p', { class: 'nb-note' }, `Tu tope de nivel en este piso: ${run.cap}. Superados: ${run.cleared}.`)) }, glyph('flag'), text);
}

function twistChip(run) {
  const twist = TWISTS[run.twist];
  if (!twist) return null;
  return h('button', { type: 'button', class: 'chip tw-twist', 'aria-label': `Rumor: ${twist.name}`, onclick: () => towerDialog(twist.name, h('p', null, twist.text), h('p', { class: 'nb-note' }, 'Cada subida trae un rumor distinto. Lo dijo el Profesor al empezar.')) }, glyph(twist.icon), h('span', { class: 'tw-twist-name' }, ` ${twist.name}`));
}

const toPlayer = (text) => text.replaceAll('{o}', /(^|_)f(_|$)/.test(playerOverworld()) ? 'a' : 'o');
const lineFor = (lines, seed) => lines[[...String(seed)].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7) % lines.length];

function stopTalk(run) {
  const person = STOP_PEOPLE[run.lastResult?.room];
  if (!person || run.lastResult?.floor !== run.floor - 1) return null;
  return sayBox(person.speaker, toPlayer(lineFor(person.lines, `${run.id}:${run.floor}`)));
}

function towerTop(run) {
  const menu = h('details', { class: 'tw-menu' }, h('summary', { 'aria-label': 'Opciones' }, glyph('menu')), h('div', { class: 'tw-menu-list' }, h('button', { class: 'btn ghost sm', onclick: towerAbandon }, glyph('flag'), ' Abandonar')));
  return h('div', { class: 'tw-top' }, floorPill(run), twistChip(run), h('span', { class: 'chip' }, AI_LABEL[run.difficulty]), h('span', { class: 'chip', 'data-tip': 'Tus puntos en esta subida' }, glyph('trophy'), ` ${pointsText(run.points ?? 0)}`), menu);
}

function towerSummary(last) {
  const won = last.status === 'cleared';
  const rival = last.lastResult?.rival;
  const title = won ? 'Salón de la Fama' : last.status === 'lost' ? `Caíste en el piso ${last.floor}` : `Abandonaste en el piso ${last.floor}`;
  const detail = [won && rival ? `Venciste a ${rival.title} ${rival.name}` : !won && last.status === 'lost' && last.current?.foe ? `contra ${last.current.foe.title} ${last.current.foe.name}` : null, AI_LABEL[last.difficulty], lengthLabel(last.length)].filter(Boolean).join(' · ');
  return h('div', { class: `card tw-end ${last.status}` },
    won && !reducedMotion() ? h('div', { class: 'pz-confetti', 'aria-hidden': 'true' }) : null,
    glyph(won ? 'crown' : last.status === 'lost' ? 'skull' : 'flag'),
    h('h2', null, title),
    h('small', { class: 'muted' }, detail),
    h('div', { class: 'tw-fame' }, last.party.map((mon) => h('span', { class: 'tw-fame-mon', 'data-tip': `${mon.name} · Nv ${mon.level}` }, ballFrame(mon), h('small', null, `Nv ${mon.level}`)))),
    won && rival?.lose ? sayBox(`${rival.title} ${rival.name}`, rival.lose, { mini: rival.key }) : null,
    h('span', { class: 'chip' }, glyph('trophy'), ` ${pointsText(last.points ?? 0)} · ${last.cleared} ${last.cleared === 1 ? 'piso superado' : 'pisos superados'}`));
}

function towerSetup(data) {
  if (!data.last) {
    return redirectTo('/?rival=torre');
  }
  music.play('tab:home');
  $app.replaceChildren(h('section', { class: 'tw-narrow' },
    towerSummary(data.last),
    h('a', { class: 'btn primary block', href: '/?rival=torre', 'data-link': true }, glyph('flag'), ' Otra subida'),
    towerStatsCard(data.records)));
}

function towerConfirm(title, text, { stay, go, onGo }) {
  const dlg = towerDialog(title,
    h('p', null, text),
    h('div', { class: 'tw-dlg-actions' },
      h('button', { class: 'btn', onclick: () => dlg.close() }, stay),
      h('button', { class: 'btn primary', onclick: (e) => { dlg.close(); onGo(e.currentTarget); } }, go)));
}

function leftBehind(run) {
  const rewards = run.picks > 0 ? run.rewards.length : 0;
  const lost = [
    rewards ? (run.picks > 1 && rewards > 1 ? `${Math.min(run.picks, rewards)} premios por elegir` : 'un premio por elegir') : null,
    run.offers.length ? 'un Pokémon que quiere unirse a tu equipo' : null,
  ].filter(Boolean);
  return lost.length ? joinNames(lost) : null;
}

function towerAbandon() {
  const dlg = towerDialog('¿Abandonar la subida?',
    h('p', null, 'Tu récord se queda con los pisos que ya superaste. No hay vuelta atrás.'),
    h('div', { class: 'tw-dlg-actions' },
      h('button', { class: 'btn', onclick: () => dlg.close() }, 'Seguir subiendo'),
      h('button', { class: 'btn danger', onclick: async (e) => { if (await towerCall(e.currentTarget, '/api/tower', { method: 'DELETE' })) dlg.close(); } }, glyph('flag'), ' Abandonar')));
}

function towerLab(run) {
  const picked = [];
  const cells = h('div', { class: 'party-row' });
  const chosen = h('div', { class: 'tw-chosen' });
  const goBtn = h('button', { class: 'btn primary', onclick: async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    if (!reducedMotion()) {
      talk.replaceWith(sayBox(PROFESSOR.name, PROFESSOR_LINES.picked));
      page.classList.remove('picking');
      await wait(1100);
      await cast.leave();
    }
    for (const map of ['fork', 'floor']) rememberEntry(run.id, `1:${map}`, cast.ways.upTo);
    towerEntrance = 'fromBelow';
    if (!(await towerCall(btn, '/api/tower/draft', { body: { offers: picked } }))) towerEntrance = null;
  } });
  const offerOf = (id) => run.offers.find((offer) => offer.id === id);
  const toggle = (offer) => {
    const at = picked.indexOf(offer.id);
    if (at >= 0) picked.splice(at, 1);
    else if (picked.length < run.starters) picked.push(offer.id);
    else return toast(`Ya elegiste ${run.starters}: toca uno para quitarlo.`);
    paint();
  };
  const sheet = (offer) => towerPrepInfo(run, offer.mon, {
    line: offer.line,
    action: (dlg) => {
      const order = picked.indexOf(offer.id);
      if (order >= 0) return h('button', { type: 'button', class: 'btn', onclick: () => { toggle(offer); dlg.close(); } }, `Quitar del equipo (${order + 1}º)`);
      if (picked.length >= run.starters) return h('button', { type: 'button', class: 'btn', disabled: true }, `Ya elegiste ${run.starters}: quita uno primero`);
      return h('button', { type: 'button', class: 'btn primary', onclick: () => { toggle(offer); dlg.close(); } }, `Elegir · ${picked.length + 1}º de ${run.starters}`);
    },
  });
  function paint() {
    cells.replaceChildren(...run.offers.map((offer) => partyCell(offer.mon, {
      selected: picked.includes(offer.id), order: picked.includes(offer.id) ? picked.indexOf(offer.id) + 1 : null,
      onclick: () => sheet(offer), label: `Ver la ficha de ${offer.mon.name}`,
    })));
    chosen.replaceChildren(...Array.from({ length: run.starters }, (_, i) => {
      const offer = offerOf(picked[i]);
      return h('button', { type: 'button', class: 'tw-chosen-slot', disabled: !offer, 'aria-label': offer ? `Quitar a ${offer.mon.name}` : 'Espacio libre', onclick: () => offer && toggle(offer) }, ballFrame(offer?.mon ?? null, { size: 'sm' }));
    }));
    goBtn.disabled = picked.length !== run.starters;
    goBtn.replaceChildren(picked.length === run.starters ? '¡Vamos!' : `Elige ${run.starters - picked.length} más`);
  }
  paint();
  const cast = towerMap({ scene: 'lab', seed: run.id, hero: playerOverworld(), foe: PROFESSOR.key, label: `Laboratorio del ${PROFESSOR.name}`, place: { name: 'Laboratorio', detail: PROFESSOR.name }, entrance: takeEntrance() ?? 'walk' });
  towerCast = cast;
  const twist = TWISTS[run.twist];
  const talk = sayBox(PROFESSOR.name, twist ? `${PROFESSOR_LINES.hello} ${PROFESSOR_LINES.twist} «${twist.name}». ${twist.text}` : PROFESSOR_LINES.hello);
  const hint = h('p', { class: 'tw-tap-hint' }, 'Toca para seguir');
  const pick = h('div', { class: 'card tw-main tw-pick', hidden: true },
    h('div', { class: 'tw-panel-head' }, h('h2', null, `Elige ${run.starters}`), h('button', { class: 'btn ghost sm', onclick: towerAbandon }, 'Cancelar')),
    h('p', { class: 'nb-note' }, 'Toca uno para ver su ficha y elegirlo. Empiezan en nivel 5 y evolucionan hacia la forma que criaste.'),
    twist ? h('div', { class: 'tw-rumor', role: 'note' }, h('span', { class: 'chip tw-rumor-chip' }, glyph(twist.icon), ` Rumor: ${twist.name}`), h('small', null, twist.text)) : null,
    cells,
    h('div', { class: 'tw-pick-bar' }, chosen, goBtn));
  const page = h('section', { class: 'tw-page' }, h('div', { class: 'tw-top' }, h('span', { class: 'tw-floor-pill' }, glyph('flag'), 'Laboratorio'), twistChip(run)), cast.el, talk, hint, pick);
  const toPick = () => {
    pick.hidden = false;
    hint.remove();
    talk.classList.add('tw-talk-done');
    page.classList.add('picking');
    if (!isDesk()) pick.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  talk.addEventListener('click', () => talk.done.then(toPick));
  hint.addEventListener('click', toPick);
  if (isDesk()) toPick();
  towerSwap(page);
  if (!reducedMotion()) cast.arrive().then(() => cast.approach());
}

const resultKey = (run) => `tw-seen:${run.id}:${run.lastResult?.floor}`;

function moveWhy(mon, move) {
  const tags = [];
  if (move.category !== 'status' && mon.types?.includes(move.type)) tags.push(['good', 'STAB ×1,5']);
  const stat = ATTACK_STAT[move.category];
  if (stat) tags.push([mon.stats?.[stat[0]] >= Math.max(mon.stats?.atk ?? 0, mon.stats?.satk ?? 0) ? 'good' : '', `${CATEGORY[move.category]}: usa su ${stat[1]} (${mon.stats?.[stat[0]]})`]);
  for (const effect of move.secondary ?? []) {
    if (effect.status) tags.push(['', `${effect.chance} % ${INFLICT[effect.status]}`]);
    if (effect.flinch) tags.push(['', `${effect.chance} % amedrentar`]);
  }
  if (move.priority > 0) tags.push(['good', 'Va primero']);
  return tags;
}

const moveWorth = (mon, move) => (move.category === 'status' ? 45 : (move.power || 40) * (mon.types?.includes(move.type) ? 1.5 : 1) * ((move.accuracy || 100) / 100));

function suggestedSwap(mon, move) {
  const equipped = mon.known.filter((known) => mon.equipped.includes(known.key));
  const weakest = [...equipped].sort((a, b) => moveWorth(mon, a) - moveWorth(mon, b))[0];
  return weakest && moveWorth(mon, weakest) < moveWorth(mon, move) ? weakest : weakest ?? null;
}

function compareTag(mon, known, move) {
  if (known.category === 'status') return ['', `Sin daño: ${(known.desc ?? '').split('.')[0].toLowerCase() || 'de estado'}`];
  if (!known.power) return ['', 'Daño fijo: vale menos cada nivel'];
  const stab = mon.types?.includes(known.type);
  if (moveWorth(mon, known) >= moveWorth(mon, move)) return ['bad', stab ? 'Más fuerte y del mismo tipo: mejor no' : 'Más fuerte: mejor no'];
  return ['good', stab ? 'Más débil' : 'Más débil y sin STAB'];
}

function forgetPicker(mon, move, { onForget, onSkip, skipLabel }) {
  const equipped = mon.known.filter((known) => mon.equipped.includes(known.key));
  let choice = suggestedSwap(mon, move);
  const suggestion = choice;
  const cta = h('button', { class: 'btn primary' });
  const grid = h('div', { class: 'tw-cmps' });
  const paint = () => {
    grid.replaceChildren(...equipped.map((known) => {
      const [tone, text] = compareTag(mon, known, move);
      return h('button', { type: 'button', class: `tw-cmp${known.key === choice?.key ? ' picked' : ''}`, onclick: () => { choice = known; paint(); } },
        h('span', { class: 'tw-cmp-head' }, h('b', null, known.name), typeChip(known.type), known.key === suggestion?.key ? h('span', { class: 'tw-sug' }, 'Sugerido') : null),
        h('small', null, `${CATEGORY[known.category] ?? ''}${known.power ? ` · Poder ${known.power}` : ''} · ${known.accuracy ? `${known.accuracy} %` : 'siempre acierta'}`),
        h('span', { class: `tw-tag ${tone}` }, text));
    }));
    cta.textContent = choice ? `Olvidar ${choice.name}` : 'Elige cuál';
    cta.disabled = !choice;
  };
  cta.onclick = (e) => onForget(e.currentTarget, choice);
  paint();
  return h('div', { class: 'tw-learn' },
    moveBlock(move, { fresh: true }),
    h('div', { class: 'tw-why' }, moveWhy(mon, move).map(([tone, text]) => h('span', { class: `tw-tag ${tone}` }, text))),
    h('span', { class: 'nb-label' }, '¿Cuál olvida?'),
    grid,
    h('div', { class: 'tw-learn-actions' }, h('button', { class: 'btn ghost', onclick: (e) => onSkip(e.currentTarget) }, skipLabel), cta));
}

function towerResults(run) {
  const result = run.lastResult;
  const steps = [];
  const rows = result.growth;
  if (result.rival || rows.length) steps.push(() => h('div', { class: 'tw-step-screen' },
    result.rival ? sayBox(`${result.rival.title} ${result.rival.name}`, result.rival.lose, { mini: result.rival.key }) : null,
    h('div', { class: 'card' }, h('div', { class: 'tw-panel-head' }, h('h2', null, `Piso ${result.floor} superado`), run.log?.at(-1)?.floor === result.floor ? h('span', { class: 'chip' }, glyph('trophy'), ` +${pointsText(run.log.at(-1).points)}`) : null), teamRows(run, { growth: rows }))));
  for (const g of rows.filter((entry) => entry.toLevel > entry.fromLevel)) {
    const mon = run.party.find((member) => member.uid === g.uid);
    if (!mon) continue;
    steps.push(() => h('div', { class: 'tw-step-screen' }, h('div', { class: 'card tw-levelup' },
      h('span', { html: creatureHTML({ sprite: g.fromSprite, rarity: 'common' }) }),
      h('b', null, `¡${g.fromName} subió al nivel ${g.toLevel}!`),
      h('div', { class: 'tw-stat-table' }, STAT_ROWS.flatMap(([label, key]) => [
        h('span', null, label), h('span', null, g.statsAfter[key]),
        h('span', { class: 'tw-up' }, g.statsAfter[key] > g.statsBefore[key] ? `+${g.statsAfter[key] - g.statsBefore[key]}` : ''),
      ])))));
    for (const move of g.learned) {
      steps.push((next) => {
        const current = towerData.run.party.find((member) => member.uid === g.uid);
        if (!current || current.equipped.includes(move.key)) return null;
        if (current.equipped.length < 4) return null;
        return h('div', { class: 'tw-step-screen' },
          sayBox(current.name, `¡Quiere aprender ${move.name}! Pero ya lleva cuatro movimientos.`),
          forgetPicker(current, move, {
            skipLabel: 'No aprenderlo',
            onSkip: () => next(),
            onForget: async (btn, known) => {
              const moves = current.equipped.map((key) => (key === known.key ? move.key : key));
              if (await towerCall(btn, `/api/tower/party/${encodeURIComponent(current.uid)}`, { method: 'PUT', body: { moves }, render: false })) next();
            },
          }));
      });
    }
    if (g.toSpecies !== g.fromSpecies) {
      steps.push((next) => {
        const sprite = h('div', { class: 'tw-evo-stage', html: creatureHTML({ sprite: g.fromSprite, rarity: 'common' }) });
        const say = sayBox('', `¿Eh? ¡${g.fromName} está evolucionando!`);
        const stop = h('button', { class: 'btn block', onclick: async (e) => {
          if (await towerCall(e.currentTarget, `/api/tower/party/${encodeURIComponent(g.uid)}/hold`, { render: false })) {
            say.replaceWith(sayBox('', `${g.fromName} dejó de evolucionar. Lo intentará en su próximo nivel.`));
            stop.remove();
            sprite.classList.remove('glowing');
          }
        } }, 'Detener');
        const screen = h('div', { class: 'tw-step-screen tw-evolving' }, sprite, say, stop);
        (async () => {
          if (!reducedMotion()) {
            sprite.classList.add('glowing');
            await wait(2600);
          }
          if (!stop.isConnected) return;
          sprite.innerHTML = creatureHTML({ sprite: g.toSprite, rarity: 'common' });
          sprite.classList.remove('glowing');
          stop.remove();
          say.replaceWith(sayBox('', `¡Felicidades! ¡Tu ${g.fromName} evolucionó en ${g.toName}!`));
        })();
        return screen;
      });
    }
  }
  let at = 0;
  const cast = floorStage(run, takeEntrance());
  const finish = () => {
    sessionFlag.set(resultKey(run));
    renderTower(towerData);
  };
  const show = () => {
    while (at < steps.length) {
      const view = steps[at](() => { at += 1; show(); });
      if (!view) { at += 1; continue; }
      const interactive = view.querySelector('.tw-learn');
      const hint = interactive ? null : h('p', { class: 'tw-tap-hint' }, 'Toca para seguir');
      const page = h('section', { class: 'tw-narrow tw-steps' }, cast.el, view, hint);
      if (!interactive) page.addEventListener('click', (e) => { if (e.target.closest('button')) return; at += 1; show(); });
      towerSwap(page);
      return;
    }
    finish();
  };
  show();
}

function monEditor(run, mon) {
  const equipped = [...mon.equipped];
  let ability = mon.ability;
  const learnedNow = new Set((run.lastResult?.growth ?? []).filter((g) => g.uid === mon.uid).flatMap((g) => g.learned.map((move) => move.key)));
  const carry = h('ul', { class: 'info-moves' });
  const also = h('ul', { class: 'info-moves' });
  const abilityBox = h('div');
  const moveItem = (move, inUse) => h('li', { class: `tw-move-pick${learnedNow.has(move.key) ? ' mv-new' : ''}`, role: 'button', tabindex: 0, 'aria-label': inUse ? `Dejar de llevar ${move.name}` : `Llevar ${move.name}`, onclick: () => {
    if (inUse) {
      if (equipped.length <= 1) return toast('Lleva al menos 1 movimiento');
      equipped.splice(equipped.indexOf(move.key), 1);
    } else {
      if (equipped.length >= 4) return toast('Ya lleva 4: quita uno de arriba primero');
      equipped.push(move.key);
    }
    paint();
  } }, ...moveDetails(move), h('span', { class: 'tw-move-action' }, inUse ? 'Quitar' : 'Llevar'));
  const paint = () => {
    carry.replaceChildren(...equipped.map((key) => moveItem(mon.known.find((move) => move.key === key), true)));
    const rest = mon.known.filter((move) => !equipped.includes(move.key));
    also.replaceChildren(...(rest.length ? rest.map((move) => moveItem(move, false)) : [h('li', { class: 'muted' }, 'Aún no sabe otros.')]));
    const info = mon.abilities.find((option) => option.key === ability) ?? mon.abilityInfo;
    abilityBox.replaceChildren(
      h('p', null, abilityChip(info)), h('p', { class: 'small' }, info?.desc ?? ''),
      h('div', { class: 'tw-ab-choices' }, mon.abilityOptions.map((option) => {
        const unlocked = mon.abilities.some((owned) => owned.key === option.key);
        return h('button', { type: 'button', class: `chip ${option.key === ability ? 'ab-on' : unlocked ? '' : 'ab-off'}`, disabled: !unlocked, 'data-tip': unlocked ? option.desc : option.hidden ? 'Se abre con un Parche Habilidad' : 'Se abre con una Cápsula Habilidad', onclick: () => { ability = option.key; paint(); } },
          option.name, option.hidden ? ' · oculta' : '', unlocked ? null : [' ', glyph('lock')]);
      })));
  };
  paint();
  const done = h('button', { class: 'btn primary block' }, 'Listo');
  const dlg = towerDialog(null,
    towerInfoCard(mon, { cap: run.cap, moves: false, ability: false, extra: [
      h('section', null, h('h3', null, 'Habilidad'), abilityBox),
      h('section', null, h('h3', null, 'Lleva a la pelea'), carry),
      h('section', null, h('h3', null, 'También sabe'), also),
    ] }),
    done,
    run.party.length > 1 ? h('button', { class: 'btn ghost danger sm', onclick: (e) => {
      if (!window.confirm(`¿Dejar ir a ${mon.name} para siempre?`)) return;
      towerCall(e.currentTarget, `/api/tower/party/${encodeURIComponent(mon.uid)}`, { method: 'DELETE' }).then((res) => res && dlg.close());
    } }, 'Dejar ir') : null);
  done.onclick = async () => {
    const same = equipped.join() === mon.equipped.join() && ability === mon.ability;
    if (same || await towerCall(done, `/api/tower/party/${encodeURIComponent(mon.uid)}`, { method: 'PUT', body: { moves: equipped, ...(ability ? { ability } : {}) } })) dlg.close();
  };
}

const joinNames = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} y ${list.at(-1)}` : list[0] ?? '');

function rewardSummary(run, reward) {
  const fits = run.party.filter((mon) => reward.fits.includes(mon.uid));
  const names = fits.map((mon) => mon.name);
  if (MOVE_REWARDS.includes(reward.kind)) {
    const move = reward.moveInfo;
    return `${CATEGORY[move.category]} · ${typeLabel(move.type)}${move.power ? ` · Poder ${move.power}` : ''} · ${move.accuracy ? `${move.accuracy} %` : 'siempre acierta'}. Para ${joinNames(names)}`;
  }
  if (['candy', 'expCandy', 'expShare', 'candyJar', 'vitamin', 'feather', 'machoBrace', 'vitaminBag', 'weights', 'idealMint', 'stone', 'linkingCord', 'bottleCap', 'goldCap', 'commonItem', 'rareItem', 'epicItem'].includes(reward.kind)) return joinNames(fits.map((mon) => `${mon.name} ${reward.reasons?.[mon.uid] ?? ''}`.trim()));
  if (['capsule', 'patch', 'shinyCharm'].includes(reward.kind)) return `Para ${joinNames(names)}`;
  return REWARD_INFO[reward.kind].text(reward);
}

function rewardRow(run, reward, { pick = false, onclick = null } = {}) {
  const info = REWARD_INFO[reward.kind];
  return h(onclick ? 'button' : 'div', { type: onclick ? 'button' : null, class: `tw-reward${pick ? ' pick' : ''}`, onclick },
    itemImg(info.icon(reward)),
    h('div', null, h('span', { class: `tw-tier tier-${reward.tier}` }, TIER_LABEL[reward.tier]), h('b', null, info.name(reward)), h('small', null, rewardSummary(run, reward))));
}

function mintStep(run, reward, mon, send) {
  let nature = null;
  const stats = h('div');
  const tag = h('span', { class: 'nature-tag' });
  const cta = h('button', { class: 'btn primary block', disabled: true });
  const chips = h('div', { class: 'tw-natures' });
  const factor = (info, key) => (info?.up === key ? 1.1 : info?.down === key ? 0.9 : 1);
  const paint = () => {
    const after = nature ? { natureInfo: nature, stats: Object.fromEntries(STAT_ROWS.map(([, key]) => [key, key === 'hp' ? mon.stats.hp : Math.floor((mon.stats[key] / factor(mon.natureInfo, key)) * factor(nature, key))])) } : null;
    stats.replaceChildren(infoStats(mon, after));
    tag.textContent = nature ? `${mon.natureInfo?.name ?? '—'} → ${nature.name}` : mon.natureInfo?.name ?? '';
    chips.replaceChildren(...run.natures.filter((option) => option.key !== mon.natureInfo?.key).map((option) => h('button', { type: 'button', class: `chip${option.key === nature?.key ? ' ab-on' : ''}`, 'data-tip': option.up ? `+${STAT_NAME[option.up]} −${STAT_NAME[option.down]}` : 'neutra', onclick: () => { nature = option; paint(); } }, option.name)));
    cta.disabled = !nature;
    cta.textContent = nature ? `Usar Menta ${nature.name}` : 'Elige una naturaleza';
  };
  cta.onclick = () => send(cta, { uid: mon.uid, nature: nature.key });
  paint();
  return [h('div', { class: 'info-card tw-info-card' }, h('div', { class: 'stats-head' }, h('h3', null, 'Así quedan sus stats'), tag), stats), chips, cta];
}

function abilityStep(reward, mon, send) {
  const options = mon.locked[reward.kind];
  return [h('div', { class: 'tw-ability-list' }, options.map((option) => h('button', { type: 'button', class: 'tw-ability', onclick: (e) => send(e.currentTarget, { uid: mon.uid, ability: option.key }) },
    h('b', null, option.name, option.hidden ? ' · oculta' : ''), h('small', { class: 'muted' }, option.desc))))];
}

function rewardDetail(run, reward) {
  const info = REWARD_INFO[reward.kind];
  const fits = run.party.filter((mon) => reward.fits.includes(mon.uid));
  let target = fits.length === 1 ? fits[0] : null;
  const body = h('div', { class: 'tw-reward-body' });
  const dlg = towerDialog(info.name(reward), body);
  const send = async (btn, choice) => {
    const res = await towerCall(btn, '/api/tower/reward', { body: { reward: reward.id, ...choice } });
    if (res) dlg.close();
  };
  const verb = { tm: 'Enseñársela a', tutor: 'Enseñársela a', eggMove: 'Enseñárselo a', powerTm: 'Enseñársela a', mushroom: 'Dársela a', memory: 'Enseñársela a', gem: 'Enseñársela a', supportTm: 'Enseñársela a', quickClaw: 'Enseñársela a', teraShard: 'Enseñársela a', weights: 'Entrenar a', idealMint: 'Usarla en', machoBrace: 'Dárselo a', vitaminBag: 'Dársela a', shinyCharm: 'Usarlo en', linkingCord: 'Evolucionar a', candy: 'Dárselo a', expCandy: 'Dárselo a', vitamin: 'Dársela a', stone: 'Evolucionar a', capsule: 'Usarla en', patch: 'Usarlo en', mint: 'Usarla en', bottleCap: 'Usarla en', goldCap: 'Usarla en', commonItem: 'Equipárselo a', rareItem: 'Equipárselo a', epicItem: 'Equipárselo a' }[reward.kind];
  const effect = (mon) => {
    if (reward.kind === 'mint') return body.replaceChildren(h('h3', null, `Menta para ${mon.name}`), ...mintStep(run, reward, mon, send));
    if (reward.kind === 'capsule' || reward.kind === 'patch') return body.replaceChildren(h('h3', null, `Habilidad para ${mon.name}`), ...abilityStep(reward, mon, send));
    if (MOVE_REWARDS.includes(reward.kind) && mon.equipped.length >= 4) {
      return body.replaceChildren(rewardRow(run, reward, { pick: true }), forgetPicker(mon, reward.moveInfo, {
        skipLabel: 'Solo aprenderlo',
        onSkip: (btn) => send(btn, { uid: mon.uid }),
        onForget: (btn, known) => send(btn, { uid: mon.uid, replace: known.key }),
      }));
    }
    return send(null, { uid: mon.uid });
  };
  const paint = () => {
    const cta = PARTY_REWARDS.includes(reward.kind)
      ? h('button', { class: 'btn primary block', onclick: (e) => send(e.currentTarget, { uid: run.party[0].uid }) }, PARTY_CTA[reward.kind])
      : h('button', { class: 'btn primary block', disabled: !target, onclick: () => effect(target) }, target ? `${verb} ${target.name}` : 'Elige a quién');
    body.replaceChildren(...[
      rewardRow(run, reward, { pick: true }),
      h('p', { class: 'small' }, info.text(reward)),
      reward.moveInfo ? moveBlock(reward.moveInfo) : null,
      target && reward.statsAfter?.[target.uid] ? h('div', { class: 'info-card tw-info-card' }, h('div', { class: 'stats-head' }, h('h3', null, `Así quedan los stats de ${target.name}`)), infoStats(target, { stats: reward.statsAfter[target.uid], natureInfo: run.natures.find((option) => option.key === reward.natures?.[target.uid]) ?? target.natureInfo })) : null,
      reward.kind === 'linkingCord' && target?.cord ? h('div', { class: 'tw-evo-line' }, h('span', { html: creatureHTML(target) }), glyph('arrow'), h('span', { html: creatureHTML({ sprite: target.cord.sprite, rarity: 'common' }) })) : null,
      reward.kind === 'stone' && target?.stone ? h('div', { class: 'tw-evo-line' }, h('span', { html: creatureHTML(target) }), glyph('arrow'), h('span', { html: creatureHTML({ sprite: target.stone.sprite, rarity: 'common' }) })) : null,
      ['egg', 'goldenEgg'].includes(reward.kind) ? null : h('span', { class: 'nb-label' }, MOVE_REWARDS.includes(reward.kind) ? 'Quién puede aprenderla' : PARTY_REWARDS.includes(reward.kind) ? 'A quiénes les sirve' : 'A quién le sirve'),
      ['egg', 'goldenEgg'].includes(reward.kind) ? null : h('div', { class: 'tw-fits' }, run.party.map((mon) => {
        const fit = reward.fits.includes(mon.uid);
        const swap = fit && MOVE_REWARDS.includes(reward.kind) && mon.equipped.length >= 4 ? suggestedSwap(mon, reward.moveInfo) : null;
        return h('button', { type: 'button', class: `tw-fit${fit ? '' : ' no'}${mon === target ? ' picked' : ''}`, disabled: !fit || PARTY_REWARDS.includes(reward.kind), onclick: () => { target = mon; paint(); } },
          h('span', { html: creatureHTML(mon) }), h('b', null, mon.name), h('small', null, swap ? `Reemplaza a ${swap.name}` : reward.reasons?.[mon.uid] ?? ''));
      })),
      cta].filter(Boolean));
  };
  paint();
}

function recruitPanel(run) {
  const guide = run.offers[0]?.guide;
  if (!run.offers.length || sessionFlag.get(`tw-recruit-skip:${run.id}:${run.floor}`)) return null;
  const join = async (offer, btn, release = null) => towerCall(btn, '/api/tower/recruit', { body: { offer: offer.id, ...(release ? { release } : {}) } });
  const choose = (offer) => {
    if (run.party.length < PARTY_LIMIT) {
      towerPrepInfo(run, offer.mon, { line: offer.line, action: (dlg) => h('button', { type: 'button', class: 'btn primary', onclick: async (e) => { if (await join(offer, e.currentTarget)) dlg.close(); } }, glyph('ball'), ` Sumar a ${offer.mon.name}`) });
      return;
    }
    const dlg = towerDialog('Tu equipo está lleno', h('p', null, `¿A quién dejas ir para sumar a ${offer.mon.name}?`),
      h('div', { class: 'party-row' }, run.party.map((mon) => partyCell(mon, { onclick: async () => { if (await join(offer, null, mon.uid)) dlg.close(); } }))));
  };
  return h('div', { class: 'tw-recruit' },
    guide.key === 'den' ? sayBox(STOP_PEOPLE.den.speaker, toPlayer(lineFor(STOP_PEOPLE.den.lines, `${run.id}:${run.floor}`))) : sayBox(guide.title, guide.line || RECRUIT_LINE, { mini: guide.key }),
    h('div', { class: 'party-row' }, run.offers.map((offer) => partyCell(offer.mon, { onclick: () => choose(offer), label: `Ver la ficha de ${offer.mon.name}` }))),
    h('button', { class: 'btn block', onclick: () => { sessionFlag.set(`tw-recruit-skip:${run.id}:${run.floor}`); renderTower(towerData); } }, 'Ahora no'));
}

function restPanel(run) {
  const recruit = recruitPanel(run);
  if (run.picks > 0 && run.rewards.length) {
    return h('div', { class: 'tw-panel' },
      stopTalk(run),
      h('div', { class: 'tw-panel-head' }, h('h2', null, run.picks > 1 ? `Elige ${run.picks} premios` : 'Elige un premio'),
        run.rerolls ? h('button', { type: 'button', class: 'chip tw-reroll', onclick: (e) => towerCall(e.currentTarget, '/api/tower/reroll') }, glyph('dice'), ` Sortear · ${run.rerolls}`) : null),
      run.rewards.map((reward) => rewardRow(run, reward, { onclick: () => rewardDetail(run, reward) })));
  }
  return recruit ?? h('div', { class: 'tw-panel' }, h('h2', null, 'Listo para subir'), h('p', { class: 'nb-note' }, 'Tu equipo se recuperó. Toca tu equipo para cambiar movimientos o habilidades antes de seguir.'));
}

let towerCast = null;

async function takeRoom(run, room, body) {
  document.querySelectorAll('.tw-room, .tw-sign').forEach((button) => { button.disabled = true; });
  const index = run.rooms.findIndex((option) => option.kind === room.kind);
  const exit = forkExits(run.rooms.length)[index];
  if (exit) rememberEntry(run.id, `${run.floor}:floor`, exit.side === 'up' ? exit.col : exit.side === 'left' ? 'right' : 'left');
  if (!reducedMotion()) await towerCast?.takeExit(index);
  towerEntrance = 'fromBelow';
  const res = await towerCall(null, '/api/tower/room', { body });
  if (!res) towerEntrance = null;
  if (!res) document.querySelectorAll('.tw-room, .tw-sign').forEach((button) => { button.disabled = false; });
  return res;
}

function chooseRoom(run, room) {
  if (room.kind !== 'deal') return takeRoom(run, room, { room: room.kind });
  const dlg = towerDialog('Pacto oscuro',
    h('p', null, 'Una figura en la sombra ofrece premios épicos… a cambio de uno de tu equipo. Se irá para siempre.'),
    h('div', { class: 'party-row' }, run.party.map((mon) => partyCell(mon, { onclick: () => { dlg.close(); towerConfirm(`¿Entregar a ${mon.name}?`, `${mon.name} deja tu equipo para siempre a cambio de los premios del pacto.`, { stay: 'Mejor no', go: `Entregar a ${mon.name}`, onGo: () => takeRoom(run, room, { room: 'deal', release: mon.uid }) }); } }))));
  return null;
}

function roomRow(run, room) {
  return h('button', { type: 'button', class: `tw-reward tw-room room-${room.kind}`, onclick: () => chooseRoom(run, room) },
    room.foe ? overworldSprite(room.foe.key, { facing: 'down', scale: 1, cls: 'tw-room-mini' }) : h('span', { class: 'tw-room-icon' }, glyph(room.icon)),
    h('div', null,
      h('b', null, room.label, room.foe ? h('span', { class: 'tw-room-who' }, ` · ${room.foe.title} ${room.foe.name}`) : null),
      room.foe ? h('span', { class: 'tw-room-meta' }, typeChips(room.types ?? []), ` ${levelsLabel(room.levels, room.level)} · ${room.teamSize} Pokémon${room.trained ? ' · entrenados' : ''}`) : null,
      h('small', null, room.hint)));
}

function matchupAgainst(run, types) {
  if (!types?.length) return null;
  const hits = (mon) => [...new Set([...(mon.types ?? []), ...mon.known.filter((move) => mon.equipped.includes(move.key) && move.category !== 'status').map((move) => move.type)])].filter((type) => types.some((foeType) => effectiveness(type, [foeType]) >= 2));
  const fears = (mon) => types.filter((type) => effectiveness(type, mon.types ?? []) >= 2);
  const strong = run.party.map((mon) => ({ mon, by: hits(mon) })).filter((entry) => entry.by.length);
  const weak = run.party.map((mon) => ({ mon, by: fears(mon) })).filter((entry) => entry.by.length);
  const line = (tone, label, list, word) => h('div', { class: 'tw-match-line' }, h('span', { class: `tw-tag ${tone}` }, label),
    list.length ? h('span', null, joinNames(list.map(({ mon, by }) => `${mon.name} (${word} ${by.map(typeLabel).join(', ')})`))) : h('span', { class: 'muted' }, 'Nadie'));
  return h('div', { class: 'tw-match' },
    line('good', 'Le ganan', strong, 'con'),
    line('bad', 'Sufren', weak, 'por'));
}

const levelsLabel = (levels, fallback) => (!levels || levels.min === levels.max ? `Nv ${levels?.min ?? fallback}` : `Nv ${levels.min} a ${levels.max}`);

function nextBattlePanel(run, cta) {
  const floor = run.current;
  const levels = run.party.map((mon) => mon.level);
  const yours = Math.min(...levels) === Math.max(...levels) ? `Nv ${levels[0]}` : `Nv ${Math.min(...levels)} a ${Math.max(...levels)}`;
  const kind = floor.room && floor.room !== 'trainer' ? ROOMS[floor.room].label : FLOOR_KIND[floor.kind].label;
  return h('div', { class: 'tw-panel' },
    h('div', { class: 'tw-foe-head' },
      avatarPic(floor.foe.key, 'md'),
      h('div', null, h('span', { class: 'tw-kind' }, glyph(FLOOR_KIND[floor.kind].icon), ` ${kind}`), h('h2', null, `${floor.foe.title} ${floor.foe.name}`))),
    h('div', { class: 'tw-facts' },
      h('div', null, h('small', null, 'Tema'), h('span', null, floor.types?.length ? typeChips(floor.types) : 'Variado')),
      h('div', null, h('small', null, 'Nivel'), h('b', null, levelsLabel(floor.levels, floor.level))),
      h('div', null, h('small', null, 'Tuyos'), h('b', null, yours), h('small', null, `tope ${run.cap}`)),
      h('div', { 'data-tip': `Al empezar eliges ${BATTLE_SIZE} de tu equipo y el rival ${BATTLE_SIZE} de los suyos.` }, h('small', null, 'Trae'), h('b', null, `${floor.teamSize} Poké.`), floor.trained ? h('small', { class: 'tw-warn' }, 'entrenados') : null)),
    matchupAgainst(run, floor.types),
    cta);
}

let towerEntrance = null;
const takeEntrance = () => {
  const entrance = towerEntrance;
  towerEntrance = null;
  return entrance;
};

const TOWER_ENTRIES = 'tower-entries';
const entriesOf = (runId) => {
  let saved = null;
  try { saved = JSON.parse(ls.get(TOWER_ENTRIES) ?? 'null'); } catch { saved = null; }
  return saved?.run === runId ? saved.entries : {};
};
const rememberEntry = (runId, key, from) => ls.set(TOWER_ENTRIES, JSON.stringify({ run: runId, entries: { ...entriesOf(runId), [key]: from } }));

function towerSwap(page) {
  const apply = () => $app.replaceChildren(page);
  if (document.startViewTransition && !reducedMotion() && $app.querySelector('.tw-map')) document.startViewTransition(apply);
  else apply();
}

function floorStage(run, entrance) {
  const floor = run.current;
  const choosing = run.status === 'climbing' && run.rooms.length > 0;
  const resting = run.status === 'resting';
  const lastStep = run.trail.find((step) => step.number === run.floor - 1);
  const stage = choosing ? 'fork' : resting ? 'rest' : 'arrive';
  const number = resting ? run.floor - 1 : run.floor;
  const id = `${run.id}:${number}:${stage}:${run.rooms.length}`;
  if (towerCast?.id === id && !entrance) return towerCast;
  const room = choosing ? null : resting ? (run.lastResult?.floor === number ? run.lastResult.room : null) : floor.room;
  const zone = ZONES.includes(room) ? room : null;
  const foe = choosing || (zone && zone !== 'hideout') ? null : resting ? lastStep?.foe ?? null : floor.foe;
  const kind = floor.room && floor.room !== 'trainer' ? ROOMS[floor.room].label : FLOOR_KIND[floor.kind].label;
  const restPlace = zone && zone !== 'hideout' ? { name: ROOMS[zone].label, detail: `Piso ${number}` } : { name: 'Descanso', detail: `Piso ${number} superado` };
  const cast = towerMap({
    scene: zone ? `zone-${zone}` : resting ? (lastStep?.scene ?? floor.scene) : floor.scene,
    seed: `${run.id}:${number}`,
    from: entriesOf(run.id)[`${number}:${choosing ? 'fork' : 'floor'}`] ?? null,
    hero: playerOverworld(),
    foe: foe?.key ?? null,
    boss: stage === 'arrive' && floor.kind !== 'trainer',
    stage,
    forks: run.rooms.length,
    label: choosing ? 'El camino se divide' : foe ? `${foe.title} ${foe.name}` : resting ? restPlace.name : kind,
    place: resting ? restPlace : { name: `Piso ${number}`, detail: choosing ? 'El camino se divide' : kind },
    compact: resting && !zone,
    entrance,
  });
  cast.id = id;
  if (choosing) cast.el.append(...forkExits(run.rooms.length).map((exit, i) => h('button', { type: 'button', class: `tw-sign tw-sign-${exit.side} room-${run.rooms[i].kind}`, style: { '--x': String(exit.col), '--y': String(exit.row) }, 'data-tip': run.rooms[i].label, 'aria-label': run.rooms[i].label, onclick: () => chooseRoom(run, run.rooms[i]) }, glyph(run.rooms[i].icon))));
  towerCast = cast;
  cast.arrive();
  return cast;
}

function moveOn(btn, run) {
  const lost = leftBehind(run);
  if (!lost) return walkUp(btn, run);
  towerConfirm('¿Subir sin elegir?', `Todavía tienes ${lost}. Si subes ahora, no hay vuelta atrás.`, { stay: 'Volver a elegir', go: 'Subir igual', onGo: () => walkUp(btn, run) });
}

async function walkUp(btn, run) {
  btn.disabled = true;
  const exit = towerCast?.ways?.upTo;
  if (exit != null) for (const map of ['fork', 'floor']) rememberEntry(run.id, `${run.floor}:${map}`, exit);
  if (!reducedMotion()) await towerCast?.leave();
  towerEntrance = 'fromBelow';
  if (!(await towerCall(btn, '/api/tower/move-on'))) towerEntrance = null;
}

async function startFight(run, cast, say, cta) {
  const floor = run.current;
  cta.disabled = true;
  if (!run.challengeId && !reducedMotion()) {
    await cast.approach();
    const talk = sayBox(`${floor.foe.title} ${floor.foe.name}`, floor.lines.hello, { mini: floor.foe.key });
    say.replaceChildren(talk);
    say.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    await Promise.race([talk.done.then(() => wait(900)), wait(2000 + floor.lines.hello.length * 26)]);
    if (floor.kind !== 'trainer') await cast.showdown(trainerImg(floor.foe.key, 'tw-vs-pic'), `${floor.foe.title} ${floor.foe.name}`);
    await cast.closeIn();
  }
  const res = await towerCall(cta, '/api/tower/fight', { render: false });
  if (!res) return;
  towerEntrance = 'battle';
  nav(`/b/${res.challengeId}`);
}

function towerClimb(run) {
  const choosing = run.status === 'climbing' && run.rooms.length > 0;
  const resting = run.status === 'resting';
  const cast = floorStage(run, takeEntrance());
  preloadOverworlds([playerOverworld(), ...run.rooms.map((room) => room.foe?.key), ...run.trail.map((step) => step.foe?.key)]);
  const say = h('div', { class: 'tw-say-slot' });
  let main;
  if (choosing) main = h('div', { class: 'tw-panel' }, h('h2', null, 'El camino se divide'), h('p', { class: 'nb-note' }, 'Cada camino trae un rival o un premio distinto. Lo que no tomes no vuelve.'), run.rooms.map((room) => roomRow(run, room)));
  else if (resting) {
    const waiting = run.picks > 0 && run.rewards.length;
    main = h('div', { class: 'tw-panel' }, restPanel(run),
      h('button', { class: `btn ${waiting ? 'ghost' : 'primary'} block tw-cta`, onclick: (e) => moveOn(e.currentTarget, run) }, glyph('arrow'), waiting ? ' Subir sin premio' : ` Subir al piso ${run.floor}`));
  } else {
    const cta = h('button', { class: 'btn primary block tw-cta' }, glyph('swords'), run.challengeId ? ' Volver a la pelea' : ' ¡A pelear!');
    cta.onclick = () => startFight(run, cast, say, cta);
    main = nextBattlePanel(run, cta);
  }
  towerSwap(h('section', { class: 'tw-page' },
    towerTop(run),
    cast.el,
    say,
    h('div', { class: 'tw-cols' },
      h('div', { class: 'card tw-main' }, main),
      h('div', { class: 'tw-side' },
        h('div', { class: 'tw-mobile-only' }, teamStrip(run)),
        h('div', { class: 'card tw-desk-only' }, h('div', { class: 'tw-panel-head' }, h('h2', null, 'Tu equipo'), h('span', { class: 'party-count' }, `${run.party.length}/${PARTY_LIMIT}`)), teamRows(run)),
        h('div', { class: 'card tw-desk-only' }, h('h2', null, 'La torre'), towerFloors(run, { ahead: 5 }))))));
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const DIFFICULTY_MULTIPLIER = { easy: 0.5, mid: 1, hard: 1.5, veryhard: 2, skynet: 3 };
const pointsText = (points) => `${points.toLocaleString('es')} pts`;

function towerScoreSheet(record) {
  const roomLabel = (entry) => (entry.room && entry.room !== 'trainer' ? ROOMS[entry.room]?.label : FLOOR_KIND[entry.kind].label);
  return towerDialog(`${record.name} · ${pointsText(record.points)}`,
    h('p', { class: 'nb-note' }, `${AI_LABEL[record.difficulty]} (×${DIFFICULTY_MULTIPLIER[record.difficulty]}) · ${record.finished ? `completó ${lengthLabel(record.length)}` : `${plural(record.cleared, 'piso superado', 'pisos superados')}`}. Cada piso suma sus puntos (ruta 100, gimnasio 300, Alto Mando 450, campeón 800) más el equipo rival (nivel × stats base), por el camino y la dificultad.`),
    h('div', { class: 'list rank-list tw-score-list' }, record.log.map((entry) => h('div', { class: 'item' },
      h('span', { class: 'row' }, h('span', { class: 'rank' }, entry.floor), h('span', { class: 'rank-who' }, h('strong', null, entry.rival ?? roomLabel(entry)), h('small', { class: 'muted' }, `${roomLabel(entry)} · ${entry.base} + ${entry.team} equipo × ${entry.multiplier.toLocaleString('es')}`))),
      h('span', { class: 'chip' }, pointsText(entry.points))))));
}

function towerStatsCard(records) {
  const head = h('div', { class: 'row between' }, h('h2', null, glyph('flag'), ' La Torre'), h('span', { class: 'muted small', tabindex: 0, 'data-tip': 'La mejor subida de cada jugador en cada dificultad. Toca a alguien para ver sus puntos piso por piso.' }, 'Por puntos, separado por dificultad'));
  if (!records.length) return h('div', { class: 'card' }, head, h('p', { class: 'muted' }, 'Nadie ha superado un piso todavía. Sube desde el inicio.'));
  const levels = Object.keys(AI_LABEL).filter((level) => records.some((record) => record.difficulty === level));
  let shown = levels.includes('mid') ? 'mid' : levels[0];
  const tabs = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Dificultad' });
  const list = h('div', { class: 'list rank-list' });
  const paint = () => {
    tabs.replaceChildren(...levels.map((level) => h('button', { type: 'button', class: 'seg-item', 'aria-pressed': String(level === shown), onclick: () => { shown = level; paint(); } }, AI_LABEL[level], h('small', null, ` ×${DIFFICULTY_MULTIPLIER[level]}`))));
    list.replaceChildren(...records.filter((record) => record.difficulty === shown).slice(0, 15).map((record, i) => h('button', { type: 'button', class: `item tw-rank-item${me() && record.trainerId === me().id ? ' is-me' : ''}`, onclick: () => towerScoreSheet(record) },
      h('span', { class: 'row' }, h('span', { class: 'rank' }, `#${i + 1}`), overworldSprite(record.avatar || 'player_m', { facing: 'down', scale: 1 }),
        h('span', { class: 'rank-who' }, h('strong', null, record.name), h('small', { class: 'muted' }, record.finished ? `Completó ${lengthLabel(record.length)}` : `Piso ${record.cleared} · ${lengthLabel(record.length)}`))),
      h('span', { class: 'chip' }, glyph('trophy'), ` ${pointsText(record.points)}`))));
  };
  paint();
  return h('div', { class: 'card' }, head, tabs, list);
}
const AI_LABEL = { easy: 'Fácil', mid: 'Media', hard: 'Difícil', veryhard: 'Muy difícil', skynet: 'Skynet' };
const BATTLE_SIZE = 3;
const CATEGORY_ICON = { physical: 'burst', special: 'spiral', status: 'diamond' };
const STAT_ROWS = [['PS', 'hp'], ['Ataque', 'atk'], ['Defensa', 'def'], ['At. Esp.', 'satk'], ['Def. Esp.', 'sdef'], ['Velocidad', 'spd']];
const STAT_NAME = Object.fromEntries(STAT_ROWS.map(([label, key]) => [key, label]));
function statBreakdown(key, base, ev, nature) {
  const effect = nature?.up === key ? ' · naturaleza +10 %' : nature?.down === key ? ' · naturaleza −10 %' : '';
  return `Base ${base} · EVs ${ev} (+${Math.floor(ev / 4)})${effect}`;
}
const STAT_SHORT = { hp: 'PS', atk: 'Atq', def: 'Def', satk: 'AtE', sdef: 'DfE', spd: 'Vel' };
function ballFrame(f, { size = 'md', label = null } = {}) {
  return h('div', { class: `ball-frame ${size}${f ? '' : ' empty'}` }, h('span', { class: 'ball-band' }), f ? h('div', { class: 'ball-mon', html: creatureHTML(f) }) : h('span', { class: 'ball-plus' }, label ?? '+'));
}

function moveDetails(m) {
  const what = moveDesc(m) || moveEffects(m).join(' ') || 'Sin efectos adicionales.';
  return [
    h('div', { class: 'mv-head' }, h('b', null, m.name), typeChip(m.type)),
    h('div', { class: 'mv-stats' },
      h('span', null, glyph(CATEGORY_ICON[m.category] ?? 'diamond'), ` ${CATEGORY[m.category] || ''}${m.power ? ` · Poder ${m.power}` : ''}`),
      m.accuracy !== undefined ? h('span', null, glyph('target'), m.accuracy ? ` Precisión ${m.accuracy}%` : ' Siempre acierta') : null,
      m.pp ? h('span', null, `PP ${m.pp}`) : null,
      m.priority > 0 ? h('span', null, glyph('bolt'), ' Va primero') : null),
    h('p', { class: 'mv-desc' }, what),
  ];
}

function prepInfoCard(f, { own, foes, close, action }) {
  const { strong, weak } = matchupOf(f, foes);
  const names = (list) => list.map((o) => o.name).join(', ');
  const matchup = [
    strong.length ? h('p', null, h('span', { class: 'tag-strong' }, glyph('swords'), ' Fuerte contra '), names(strong)) : null,
    weak.length ? h('p', null, h('span', { class: 'tag-weak' }, glyph('shield'), ' Cuidado con '), names(weak)) : null,
  ].filter(Boolean);
  return h(
    'div',
    { class: 'info-card prep-info-card' },
    h('button', { class: 'info-close', type: 'button', 'aria-label': 'Cerrar', onclick: close }, '×'),
    h('header', null,
      h('div', { class: 'info-sprite', html: creatureHTML(f) }),
      h('div', null, h('h2', null, f.name, ' ', genderMark(f.gender) ?? ''), typeChips(f.types ?? []), own && f.abilityInfo ? h('p', { class: 'prep-ability' }, abilityChip(f.abilityInfo), ' ', h('span', { class: 'muted small' }, f.abilityInfo.desc)) : null),
    ),
    h('section', { class: 'prep-matchup' }, ...(matchup.length ? matchup : [h('p', { class: 'muted' }, 'Sin ventajas ni amenazas de tipo contra el otro equipo.')])),
    own && f.speciesBase ? h('section', null, h('div', { class: 'stats-head' }, h('h3', null, 'Stats'), natureTag(f)), statChips(f)) : null,
    own
      ? h('section', null, h('ul', { class: 'info-moves' }, f.moves.map((m) => h('li', null, ...moveDetails(m)))))
      : h('section', null, h('p', { class: 'muted small' }, 'Sus movimientos y su habilidad se descubren durante la pelea.')),
    action ? h('div', { class: 'prep-info-action' }, action) : null,
  );
}

const natureClass = (f, key) => (f.natureInfo?.up === key ? 'nat-up' : f.natureInfo?.down === key ? 'nat-down' : null);
const natureMark = (f, key) => (f.natureInfo?.up === key ? h('em', { class: 'nat-mark up', 'aria-label': 'sube por naturaleza' }, '▲') : f.natureInfo?.down === key ? h('em', { class: 'nat-mark down', 'aria-label': 'baja por naturaleza' }, '▼') : null);
const evGain = (f, key) => ((f.evs?.[key] ?? 0) >= 4 ? h('small', { class: 'ev-gain', 'data-tip': `${f.evs[key]} EVs: ya incluidos en el número` }, `(+${Math.floor(f.evs[key] / 4)})`) : null);

function natureTag(f) {
  const nature = f.natureInfo;
  if (!nature) return null;
  return h('span', { class: 'nature-tag', tabindex: 0, 'data-tip': nature.up ? `Naturaleza ${nature.name}: +10 % ${STAT_NAME[nature.up]}, −10 % ${STAT_NAME[nature.down]}` : `Naturaleza ${nature.name}: no cambia ningún stat` },
    nature.name,
    ...(nature.up ? [h('em', { class: 'up' }, `▲${STAT_SHORT[nature.up]}`), h('em', { class: 'down' }, `▼${STAT_SHORT[nature.down]}`)] : [h('em', null, 'neutra')]));
}

function statChips(f) {
  return h('div', { class: 'stat-chips' }, STAT_ROWS.map(([label, key]) => h('span', { class: natureClass(f, key), tabindex: 0, 'data-tip': `${label}: ${statBreakdown(key, f.speciesBase[key], f.evs?.[key] ?? 0, f.natureInfo)}` },
    h('small', null, STAT_SHORT[key], natureMark(f, key)),
    h('b', null, f.stats[key]),
    evGain(f, key) ?? h('small', { class: 'ev-gain none' }, '·'))));
}

function matchupOf(f, foes) {
  const attacking = f.moves?.length ? [...new Set(f.moves.filter((m) => m.category !== 'status' && m.power).map((m) => m.type))] : f.types ?? [];
  const strong = foes.filter((o) => attacking.some((t) => effectiveness(t, o.types) >= 2));
  const weak = foes.filter((o) => (o.types ?? []).some((t) => effectiveness(t, f.types) >= 2));
  return { strong, weak, byMoves: !!f.moves?.length };
}

fallBackToRaw(document);
const paintRoute = () => {
  if (loadedPath === null || currentURL() !== shownPath) route();
};
export function renderRoute(options = {}) {
  mounted = true;
  if (options?.scroll) scrollOnSwap = true;
  appSwap.attach();
  firstPaint.then(paintRoute, paintRoute);
}
export function leaveRoute() {
  mounted = false;
  routeSeq += 1;
  loadedPath = null;
  appSwap.detach();
  scrollOnSwap = false;
}
