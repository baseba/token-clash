import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HELD_ITEMS, boosterOf, isHeldItem } from './held-items.js';

test('every held item shows the player its name, rarity and effect', () => {
  assert.deepEqual(
    Object.values(HELD_ITEMS).map((item) => [item.key, item.name, item.tier, item.desc]),
    [
      ['charcoal', 'Carbón', 'common', 'Los movimientos de tipo Fuego pegan un 20 % más fuerte.'],
      ['mystic-water', 'Agua Mística', 'common', 'Los movimientos de tipo Agua pegan un 20 % más fuerte.'],
      ['miracle-seed', 'Semilla Milagro', 'common', 'Los movimientos de tipo Planta pegan un 20 % más fuerte.'],
      ['magnet', 'Imán', 'common', 'Los movimientos de tipo Eléctrico pegan un 20 % más fuerte.'],
      ['never-melt-ice', 'Antiderretir', 'common', 'Los movimientos de tipo Hielo pegan un 20 % más fuerte.'],
      ['black-belt', 'Cinturón Negro', 'common', 'Los movimientos de tipo Lucha pegan un 20 % más fuerte.'],
      ['poison-barb', 'Flecha Venenosa', 'common', 'Los movimientos de tipo Veneno pegan un 20 % más fuerte.'],
      ['soft-sand', 'Arena Fina', 'common', 'Los movimientos de tipo Tierra pegan un 20 % más fuerte.'],
      ['sharp-beak', 'Pico Afilado', 'common', 'Los movimientos de tipo Volador pegan un 20 % más fuerte.'],
      ['twisted-spoon', 'Cuchara Torcida', 'common', 'Los movimientos de tipo Psíquico pegan un 20 % más fuerte.'],
      ['silver-powder', 'Polvo Plata', 'common', 'Los movimientos de tipo Bicho pegan un 20 % más fuerte.'],
      ['hard-stone', 'Piedra Dura', 'common', 'Los movimientos de tipo Roca pegan un 20 % más fuerte.'],
      ['spell-tag', 'Hechizo', 'common', 'Los movimientos de tipo Fantasma pegan un 20 % más fuerte.'],
      ['dragon-fang', 'Colmillo Dragón', 'common', 'Los movimientos de tipo Dragón pegan un 20 % más fuerte.'],
      ['black-glasses', 'Gafas de Sol', 'common', 'Los movimientos de tipo Siniestro pegan un 20 % más fuerte.'],
      ['metal-coat', 'Revestimiento Metálico', 'common', 'Los movimientos de tipo Acero pegan un 20 % más fuerte.'],
      ['silk-scarf', 'Pañuelo Seda', 'common', 'Los movimientos de tipo Normal pegan un 20 % más fuerte.'],
      ['muscle-band', 'Cinta Fuerte', 'common', 'Sus ataques físicos pegan un 10 % más fuerte.'],
      ['wise-glasses', 'Gafas Especiales', 'common', 'Sus ataques especiales pegan un 10 % más fuerte.'],
      ['scope-lens', 'Periscopio', 'common', 'Sube un nivel su probabilidad de golpe crítico.'],
      ['wide-lens', 'Lupa', 'common', 'Sus movimientos aciertan un 10 % más.'],
      ['leftovers', 'Restos', 'rare', 'Recupera 1/16 de sus PS al final de cada turno.'],
      ['shell-bell', 'Campana Concha', 'rare', 'Recupera 1/8 del daño que hace con cada ataque.'],
      ['sitrus-berry', 'Baya Zidra', 'rare', 'Una vez, cuando sus PS bajan a la mitad, recupera 1/4.'],
      ['lum-berry', 'Baya Ziuela', 'rare', 'Una vez, se cura del primer problema de estado que sufra.'],
      ['focus-band', 'Cinta Focus', 'rare', 'Un 10 % de las veces aguanta con 1 PS un golpe que lo debilitaría.'],
      ['rocky-helmet', 'Casco Dentado', 'rare', 'Quien lo golpea con contacto pierde 1/6 de sus PS.'],
      ['eviolite', 'Mineral Evolutivo', 'rare', 'Si aún puede evolucionar, su Defensa y su Defensa Especial suben un 50 %.'],
      ['life-orb', 'Vidasfera', 'epic', 'Sus ataques pegan un 30 % más fuerte, pero cada uno le cuesta 1/10 de sus PS.'],
      ['expert-belt', 'Cinta Experto', 'epic', 'Sus ataques supereficaces pegan un 20 % más fuerte.'],
      ['focus-sash', 'Banda Focus', 'epic', 'Una vez, con los PS llenos, aguanta con 1 PS un golpe que lo debilitaría.'],
    ],
  );
});

test('every attacking type but fairy has the one booster the tower offers for it', () => {
  const types = ['fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'normal', 'fairy'];
  assert.deepEqual(Object.fromEntries(types.map((type) => [type, boosterOf(type)])), {
    fire: 'charcoal',
    water: 'mystic-water',
    grass: 'miracle-seed',
    electric: 'magnet',
    ice: 'never-melt-ice',
    fighting: 'black-belt',
    poison: 'poison-barb',
    ground: 'soft-sand',
    flying: 'sharp-beak',
    psychic: 'twisted-spoon',
    bug: 'silver-powder',
    rock: 'hard-stone',
    ghost: 'spell-tag',
    dragon: 'dragon-fang',
    dark: 'black-glasses',
    steel: 'metal-coat',
    normal: 'silk-scarf',
    fairy: null,
  });
});

test('only a key from the catalog counts as a held item', () => {
  assert.equal(isHeldItem('leftovers'), true);
  assert.equal(isHeldItem('potion'), false);
  assert.equal(isHeldItem(''), false);
  assert.equal(isHeldItem(null), false);
});

test('a name every object inherits is not a held item', () => {
  for (const key of ['constructor', 'toString', '__proto__']) assert.equal(isHeldItem(key), false, key);
});
