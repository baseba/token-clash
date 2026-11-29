let navigateTo = null;
let mounted = false;
const currentURL = () => location.pathname + location.search + location.hash;

export function connectShell(shell) {
  navigateTo = shell.navigate;
}

function route() {
  if (mounted) navigateTo('/', { replace: true });
}

function nav(path) {
  if (path !== currentURL()) return navigateTo(path, { scroll: true });
  if (mounted) return route();
  window.scrollTo(0, 0);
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

export function renderRoute() {
  mounted = true;
  queueMicrotask(route);
}
export function leaveRoute() {
  mounted = false;
}
