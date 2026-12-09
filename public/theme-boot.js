{
  const THEME_KEY = 'tc_theme';
  const readStoredTheme = () => {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch {
      return null;
    }
  };
  const storedTheme = readStoredTheme();
  if (storedTheme) {
    const root = document.documentElement;
    root.dataset.theme = storedTheme;
    const background = getComputedStyle(root).getPropertyValue('--bg').trim();
    if (background) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
  }
}
