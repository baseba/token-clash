import { untrack } from 'solid-js';
import { createRouter, useLocation, useNavigate } from '@solidjs/router';
import { GithubCallbackPage } from './pages/auth/GithubCallbackPage.tsx';
import { HelpPage } from './pages/help/HelpPage.tsx';
import { HELP_PATH } from './lib/help.ts';
import { BattlePage } from './pages/room/battle/BattlePage.tsx';
import { CollectionPage } from './pages/collection/CollectionPage.tsx';
import { HomePage } from './pages/home/HomePage.tsx';
import { PokedexPage } from './pages/pokedex/PokedexPage.tsx';
import { ProfilePage } from './pages/profile/ProfilePage.tsx';
import { QueuePage } from './pages/queue/QueuePage.tsx';
import { RecyclingPage } from './pages/recycling/RecyclingPage.tsx';
import { StatsPage } from './pages/stats/StatsPage.tsx';
import { TRAINER_ID } from './pages/stats/stats.ts';
import { TrainerPage } from './pages/stats/TrainerPage.tsx';
import { ROOM_ID } from './pages/room/tournament/tournament.ts';
import { TournamentPage } from './pages/room/tournament/TournamentPage.tsx';
import { TowerPage } from './pages/tower/TowerPage.tsx';
import { GITHUB_CALLBACK_PATH } from './auth/github.ts';
import { MyRooms } from './pages/room/mine/MyRooms.tsx';
import { Shell } from './shell/Shell.tsx';

function Redirect(props: { to: string; keepQuery?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const query = props.keepQuery ? untrack(() => location.search + location.hash) : '';
  navigate(props.to + query, { replace: true, scroll: false });
  return null;
}

export function App() {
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
      { path: '/cola/:id', matchFilters: { id: ROOM_ID }, component: QueuePage },
      { path: '/equipo', component: () => <Redirect to="/coleccion" keepQuery /> },
      { path: '/tienda', component: () => <Redirect to="/perfil" keepQuery /> },
      { path: '/torre', component: TowerPage },
      { path: HELP_PATH, component: HelpPage },
      { path: GITHUB_CALLBACK_PATH, component: GithubCallbackPage },
      { path: '*path', component: () => <Redirect to="/" /> },
    ],
    explicitLinks: true,
    scrollRestoration: false,
  });
  return (
    <Router>
      {(route) => <Shell rooms={<MyRooms />}>{route.children}</Shell>}
    </Router>
  );
}
