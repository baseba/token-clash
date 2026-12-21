export const HELP_PATH = '/ayuda';

export const HELP_SECTIONS = {
  play: 'jugar',
  pokeTokenBar: 'poketokenbar',
  save: 'save',
  hacker: 'modo-hacker',
  account: 'cuenta',
  phone: 'celular',
} as const;

export const HELP_LINKS = Object.fromEntries(Object.entries(HELP_SECTIONS).map(([topic, id]) => [topic, `${HELP_PATH}#${id}`])) as Record<keyof typeof HELP_SECTIONS, string>;
