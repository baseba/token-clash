import { untrack } from 'solid-js';
import { createRouter, useLocation, useNavigate } from '@solidjs/router';
import { LegacyBridge, LegacyHost, type LegacyApp } from './legacy/LegacyHost.tsx';

function Redirect(props: { to: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  navigate(props.to + untrack(() => location.search), { replace: true, scroll: false });
  return null;
}

export function App(props: { legacy: LegacyApp }) {
  const Router = createRouter({
    routes: [
      { path: '/equipo', component: () => <Redirect to="/coleccion" /> },
      { path: '/tienda', component: () => <Redirect to="/perfil" /> },
      { path: '*path', component: () => <LegacyHost legacy={props.legacy} /> },
    ],
    explicitLinks: true,
    scrollRestoration: false,
  });
  return <Router>{(route) => <LegacyBridge legacy={props.legacy}>{route.children}</LegacyBridge>}</Router>;
}
