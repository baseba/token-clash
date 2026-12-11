import { For } from 'solid-js';
import { Glyph } from '../../ui/Glyph.tsx';
import { chooseRetro, chooseTheme, currentTheme, retroMode, THEMES } from '../../theme/theme.ts';

const STEP_KEYS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

function stepTo(event: KeyboardEvent, index: number) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const step = STEP_KEYS[event.key];
  const target = event.key === 'Home' ? 0 : event.key === 'End' ? THEMES.length - 1 : step === undefined ? null : (index + step + THEMES.length) % THEMES.length;
  if (target === null) return;
  event.preventDefault();
  chooseTheme(THEMES[target].id);
  const cards = (event.currentTarget as HTMLElement).parentElement?.children;
  (cards?.[target] as HTMLElement | undefined)?.focus();
}

export function ThemeSection() {
  return (
    <section class="card theme-section">
      <h2>
        <Glyph name="palette" /> Tema
      </h2>
      <p class="muted small">Los colores de toda la página, inspirados en cada región. Se guarda en este dispositivo.</p>
      <div class="theme-grid" role="radiogroup" aria-label="Tema">
        <For each={THEMES}>
          {(theme, index) => {
            const checked = () => currentTheme() === theme.id;
            return (
              <button
                type="button"
                role="radio"
                class="theme-card"
                data-theme={theme.id}
                aria-checked={checked() ? 'true' : 'false'}
                tabindex={checked() ? 0 : -1}
                onClick={() => chooseTheme(theme.id)}
                onKeyDown={(event) => stepTo(event, index())}
              >
                <span class="theme-swatches" aria-hidden="true">
                  <i class="swatch-bg" />
                  <i class="swatch-card" />
                  <i class="swatch-accent" />
                  <i class="swatch-brand" />
                </span>
                <b class="theme-region">{theme.region}</b>
                <span class="theme-games">{theme.games}</span>
              </button>
            );
          }}
        </For>
      </div>
      <label class="toggle-switch retro-switch">
        <input type="checkbox" role="switch" aria-describedby="retro-hint" checked={retroMode()} onChange={(event) => chooseRetro(event.currentTarget.checked)} />
        <span class="toggle-track" aria-hidden="true">
          <i />
        </span>
        <span class="toggle-switch-label">Modo retro</span>
      </label>
      <p id="retro-hint" class="muted small retro-hint">Letras y ventanas de 16 bits, pantalla de tubo y contadores LCD. Se guarda en este dispositivo.</p>
    </section>
  );
}
