export const HELP_PATH = '/ayuda';

export const HELP_SECTIONS = {
  play: 'jugar',
  phone: 'celular',
  duel: 'duelo',
  doubles: 'dobles',
  duo: '2-vs-2',
  tournament: 'torneos',
  ai: 'ia',
  tower: 'torre',
  rules: 'reglas',
  timers: 'tiempos',
  collection: 'coleccion',
  shop: 'tienda',
  unlocks: 'entrenadores',
  ranking: 'ranking',
  spectators: 'espectadores',
  chat: 'chat',
  radio: 'radio',
  save: 'save',
  pokeTokenBar: 'poketokenbar',
  appGithub: 'github-en-la-app',
  hacker: 'modo-hacker',
  account: 'cuenta',
  github: 'github',
  sessions: 'sesiones',
} as const;

export const HELP_LINKS = Object.fromEntries(Object.entries(HELP_SECTIONS).map(([topic, id]) => [topic, `${HELP_PATH}#${id}`])) as Record<keyof typeof HELP_SECTIONS, string>;
