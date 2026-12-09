{
  const THEME_KEY = 'tc_theme';
  const RETRO_KEY = 'tc_retro';
  const readStored = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const root = document.documentElement;
  if (readStored(RETRO_KEY) === '1') root.dataset.retro = '';
  const storedTheme = readStored(THEME_KEY);
  if (storedTheme) {
    root.dataset.theme = storedTheme;
    const background = getComputedStyle(root).getPropertyValue('--bg').trim();
    if (background) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
  }
}
