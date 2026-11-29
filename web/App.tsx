import { untrack } from 'solid-js';
import { createRouter, useLocation, useNavigate } from '@solidjs/router';
import { LegacyBridge, LegacyHost, type LegacyApp } from './legacy/LegacyHost.tsx';
import { BattlePage } from './pages/battle/BattlePage.tsx';
import { CollectionPage } from './pages/collection/CollectionPage.tsx';
import { HomePage } from './pages/home/HomePage.tsx';
import { PokedexPage } from './pages/pokedex/PokedexPage.tsx';
import { ProfilePage } from './pages/profile/ProfilePage.tsx';
import { RecyclingPage } from './pages/recycling/RecyclingPage.tsx';
import { StatsPage } from './pages/stats/StatsPage.tsx';
import { TRAINER_ID } from './pages/stats/stats.ts';
import { TrainerPage } from './pages/stats/TrainerPage.tsx';
import { ROOM_ID } from './pages/tournament/tournament.ts';
import { TournamentPage } from './pages/tournament/TournamentPage.tsx';
import { TowerPage } from './pages/tower/TowerPage.tsx';
import { Shell } from './shell/Shell.tsx';

function Redirect(props: { to: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  navigate(props.to + untrack(() => location.search + location.hash), { replace: true, scroll: false });
  return null;
}

export function App(props: { legacy: LegacyApp }) {
  const Router = createRouter({
    routes: [
      { path: '/', component: HomePage },
      { path: '/pokedex', component: PokedexPage },
      { path: '/stats', component: StatsPage },
      { path: '/entrenador/:id', matchFilters: { id: TRAINER_ID }, component: TrainerPage },
      { path: '/perfil', component: ProfilePage },
      { path: '/reciclaje', component: RecyclingPage },
      { path: '/coleccion', component: CollectionPage },
      { path: '/t/:id', matchFilters: { id: ROOM_ID }, component: TournamentPage },
      { path: '/b/:id', matchFilters: { id: ROOM_ID }, component: BattlePage },
      { path: '/equipo', component: () => <Redirect to="/coleccion" /> },
      { path: '/tienda', component: () => <Redirect to="/perfil" /> },
      { path: '/torre', component: TowerPage },
      { path: '*path', component: () => <LegacyHost legacy={props.legacy} /> },
    ],
    explicitLinks: true,
    scrollRestoration: false,
  });
  return (
    <Router>
      {(route) => (
        <Shell>
          {(app) => (
            <LegacyBridge legacy={props.legacy} app={app}>
              {route.children}
            </LegacyBridge>
          )}
        </Shell>
      )}
    </Router>
  );
}
