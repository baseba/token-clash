const SILVER = { sat: 0.07, light: 1.12 };
const GOLD = { hue: 43, satFloor: 0.75, uniform: true };
const BRONZE = { hue: 25, sat: 0.55, light: 0.85, uniform: true };
const RUBY = { hue: 348 };
const HISUI = { hue: 32, sat: 0.38, light: 0.95, uniform: true };

const recolor = (id, name, tone) => ({ id, name, tone });

const RECOLORS_OF = {
  pb: [recolor('bonguri-azul', 'Bonguri Azul', { hue: 220 }), recolor('bonguri-amarillo', 'Bonguri Amarillo', { hue: 50 }), recolor('bonguri-verde', 'Bonguri Verde', { hue: 125 })],
  gb: [recolor('safari', 'Safari', { hue: 80, sat: 0.5, uniform: true }), recolor('hisui', 'Hisui', HISUI)],
  ub: [recolor('plata', 'Plata', SILVER), recolor('hisui', 'Hisui', HISUI)],
  lb: [recolor('platino', 'Platino', { sat: 0.05, light: 1.05 }), recolor('rubi', 'Rubí', RUBY)],
  rb: [recolor('shiny-raro', 'Shiny raro', { hue: 215, uniform: true }), recolor('shiny-epico', 'Shiny épico', { hue: 0, satFloor: 0.7, uniform: true })],
  mb: [recolor('oro', 'Oro', GOLD), recolor('plata', 'Plata', SILVER), recolor('bronce', 'Bronce', BRONZE)],
  mt: [recolor('matcha', 'Matcha', { hue: 85 }), recolor('eucalipto', 'Eucalipto', { hue: 175, sat: 0.4 })],
  sk: [recolor('cherrim-nublado', 'Cherrim Nublado', { hue: 300, light: 0.85 }), recolor('glicina', 'Glicina', { hue: 265, light: 1.1 })],
  ic: [recolor('escarcha', 'Escarcha', { hue: 195, sat: 0.4, light: 1.2 }), recolor('aurora', 'Aurora', { hue: 160 })],
  vo: [recolor('magma', 'Magma', { hue: 355 }), recolor('azufre', 'Azufre', { hue: 52 })],
  sd: [recolor('darkrai', 'Darkrai', { hue: 355 }), recolor('medianoche', 'Medianoche', { hue: 230 })],
  au: [recolor('plata', 'Plata', SILVER), recolor('bronce', 'Bronce', BRONZE)],
  oc: [recolor('arrecife', 'Arrecife', { hue: 175 }), recolor('abisal', 'Abisal', { hue: 232, light: 0.75 })],
  li: [recolor('limon', 'Limón', { hue: 54 }), recolor('naranja', 'Naranja', { hue: 30 })],
  tr: [recolor('arcilla', 'Arcilla', { hue: 12 }), recolor('arena', 'Arena', { hue: 40, light: 1.25 })],
  ma: [recolor('lavanda', 'Lavanda', { hue: 255 }), recolor('orquidea', 'Orquídea', { hue: 315 })],
  tx: [recolor('acido', 'Ácido', { hue: 75, uniform: true }), recolor('toxapex', 'Toxapex', { hue: 200 })],
  el: [recolor('plasma', 'Plasma', { hue: 190 }), recolor('tormenta', 'Tormenta', { hue: 275 })],
  fn: [recolor('ectoplasma', 'Ectoplasma', { hue: 130 }), recolor('fuego-fatuo', 'Fuego fatuo', { hue: 190 })],
  ac: [recolor('oxido', 'Óxido', { hue: 18, satFloor: 0.55 }), recolor('pavonado', 'Pavonado', { hue: 228, satFloor: 0.45 })],
  ps: [recolor('mewtwo', 'Mewtwo', { hue: 275, light: 1.1 }), recolor('hypno', 'Hypno', { hue: 50 })],
  dc: [recolor('flygon', 'Flygon', { hue: 140 }), recolor('dragonite', 'Dragonite', { hue: 30 })],
  cs: [recolor('deoxys', 'Deoxys', { hue: 10 }), recolor('cosmog', 'Cosmog', { hue: 225 })],
  rs: [recolor('oro-blanco', 'Oro blanco', { sat: 0.1, light: 1.15 }), recolor('cobre', 'Cobre', { hue: 20, satFloor: 0.6 })],
  ge: [recolor('trebol-rojo', 'Trébol rojo', { hue: 350 }), recolor('trebol-blanco', 'Trébol blanco', { sat: 0.12, light: 1.3 })],
  ur: [recolor('amarilla', 'Amarilla', { hue: 50 }), recolor('rosa', 'Rosa', { hue: 330 })],
  up: [recolor('nebulosa', 'Nebulosa', { hue: 320 }), recolor('estrella-dorada', 'Estrella dorada', { hue: 45 })],
  lz: [recolor('volbeat', 'Volbeat', { hue: 70 }), recolor('illumise', 'Illumise', { hue: 280 })],
  le: [recolor('uranio', 'Uranio', { hue: 62 }), recolor('cherenkov', 'Cherenkov', { hue: 200 })],
  rc: [recolor('game-boy', 'Game Boy', { hue: 85, sat: 0.5 }), recolor('atomic-purple', 'Atomic Purple', { hue: 275 })],
  rj: [recolor('bronce-antiguo', 'Bronce antiguo', { hue: 30, sat: 0.5 }), recolor('lapislazuli', 'Lapislázuli', { hue: 225 })],
  mc: [recolor('tormenta-de-arena', 'Tormenta de arena', { hue: 38, sat: 0.45 }), recolor('granizo', 'Granizo', { hue: 195, sat: 0.4, light: 1.2 })],
  mo: [recolor('pulsar', 'Púlsar', { hue: 190 }), recolor('cuasar', 'Cuásar', { hue: 25 })],
  gn: [recolor('primavera', 'Primavera', { hue: 330 }), recolor('verano', 'Verano', { hue: 120 }), recolor('invierno', 'Invierno', { hue: 200, sat: 0.3, light: 1.25 })],
  ua: [recolor('lanturn', 'Lanturn', { hue: 52 }), recolor('tentacruel', 'Tentacruel', { hue: 350 })],
  uv: [recolor('neon-rosa', 'Neón rosa', { hue: 320 }), recolor('neon-cian', 'Neón cian', { hue: 185 })],
  lr: [recolor('bario', 'Bario', { hue: 125 }), recolor('cobre', 'Cobre', { hue: 215 })],
  ro: [recolor('greninja', 'Greninja', { hue: 215 }), recolor('ninjask', 'Ninjask', { hue: 50 })],
  rv: [recolor('hoopa', 'Hoopa', { hue: 320 }), recolor('delphox', 'Delphox', { hue: 8 })],
  ms: [recolor('applin', 'Applin', { hue: 355 }), recolor('jardin-lunar', 'Jardín lunar', { hue: 232 })],
  mr: [recolor('mismagius', 'Mismagius', { hue: 285 }), recolor('chandelure', 'Chandelure', { hue: 215 }), recolor('houndoom', 'Houndoom', { hue: 25 })],
  mp: [recolor('solgaleo', 'Solgaleo', { hue: 40 }), recolor('aurora', 'Aurora', { hue: 155 }), recolor('lunala', 'Lunala', { hue: 270 })],
  mx: [recolor('yveltal', 'Yveltal', { hue: 355 }), recolor('zekrom', 'Zekrom', { hue: 205 }), recolor('rayquaza', 'Rayquaza', { hue: 140 })],
  mm: [recolor('pildora-roja', 'Píldora roja', { hue: 0 }), recolor('pildora-azul', 'Píldora azul', { hue: 220 }), recolor('magenta', 'Magenta', { hue: 305 })],
  md: [recolor('plata', 'Plata', SILVER), recolor('rubi', 'Rubí', RUBY), recolor('diancie', 'Diancie', { hue: 330 })],
};

export const BALL_RECOLORS = Object.entries(RECOLORS_OF).flatMap(([base, recolors]) => recolors.map(({ id, name, tone }) => ({ key: `${base}-${id}`, base, name, tone })));

const RECOLOR_BY_KEY = new Map(BALL_RECOLORS.map((recolor) => [recolor.key, recolor]));

export const ballRecolor = (key) => RECOLOR_BY_KEY.get(key) ?? null;

export const recolorsOf = (base) => BALL_RECOLORS.filter((recolor) => recolor.base === base);

const GRAY_SAT = 0.12;
const TINT_RAMP = 0.1;

export function rgbToHsl([r, g, b]) {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
  return [h * 60, s, l];
}

export function hslToRgb([h, s, l]) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [0, 8, 4].map((n) => Math.round(f(n) * 255));
}

export const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export const rgbToHex = (rgb) => `#${rgb.map((value) => value.toString(16).padStart(2, '0')).join('')}`;

export const luma = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;

const MAX_LIGHT = 0.97;
const LIGHT_SEARCH_STEPS = 16;

function lightForLuma(hue, sat, target) {
  let [low, high] = [0, MAX_LIGHT];
  for (let step = 0; step < LIGHT_SEARCH_STEPS; step++) {
    const middle = (low + high) / 2;
    if (luma(hslToRgb([hue, sat, middle])) < target) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

export function toneRgb(rgb, tone, baseHue, keepDark = false) {
  const [h, s, l] = rgbToHsl(rgb);
  if (s <= GRAY_SAT || l >= MAX_LIGHT) return rgb;
  const strength = Math.min(1, (s - GRAY_SAT) / TINT_RAMP);
  const hue = tone.hue === undefined ? h : tone.uniform || baseHue === null ? tone.hue : (((tone.hue + h - baseHue) % 360) + 360) % 360;
  const sat = tone.sat !== undefined ? Math.min(s, tone.sat) : Math.max(s, Math.min(tone.satFloor ?? 0.45, GRAY_SAT + (s - GRAY_SAT) * 4));
  const light = Math.min(MAX_LIGHT, l * (1 + ((tone.light ?? 1) - 1) * strength));
  if (!keepDark) return hslToRgb([hue, sat, light]);
  return hslToRgb([hue, sat, Math.min(light, lightForLuma(hue, sat, luma(rgb)))]);
}
