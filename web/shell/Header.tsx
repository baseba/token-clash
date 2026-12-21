import { useLocation } from '@solidjs/router';
import { Glyph } from '../ui/Glyph.tsx';
import { served } from '../served.ts';
import { HELP_PATH } from '../lib/help.ts';
import { SoundBar } from './SoundBar.tsx';
import { WhoBar } from './WhoBar.tsx';

const TABS = [
  { path: '/', nav: 'home', label: 'Inicio', glyph: 'home' },
  { path: '/coleccion', nav: 'collection', label: 'Colección', glyph: 'ball' },
  { path: '/pokedex', nav: 'pokedex', label: 'Pokédex', glyph: 'dex' },
  { path: '/perfil', nav: 'profile', label: 'Perfil', glyph: 'cap' },
  { path: '/stats', nav: 'stats', label: 'Stats', glyph: 'chart' },
  { path: '/reciclaje', nav: 'recycling', label: 'Reciclaje', glyph: 'recycle' },
  { path: HELP_PATH, nav: 'help', label: 'Ayuda', glyph: 'question' },
];

export function Header() {
  const location = useLocation();
  return (
    <header class="top">
      <a class="logo" href="/" data-link="">
        <img class="logo-mark" src={served('/icons/token-ball.svg')} alt="" width="34" height="34" /> <span class="logo-text">Token Clash</span>
      </a>
      <nav class="nav" aria-label="Principal">
        {TABS.map((tab) => (
          <a href={tab.path} data-link="" data-nav={tab.nav} data-tip={tab.label} aria-label={tab.label} aria-current={location.pathname === tab.path ? 'page' : undefined}>
            <Glyph name={tab.glyph} />
          </a>
        ))}
      </nav>
      <SoundBar />
      <WhoBar />
    </header>
  );
}
