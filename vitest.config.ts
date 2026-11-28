import { defineConfig } from 'vitest/config';
import solid from '@solidjs/vite-plugin';

export default defineConfig({
  plugins: [solid()],
  resolve: { dedupe: ['solid-js', '@solidjs/web', '@solidjs/router'] },
  test: { environment: 'jsdom', include: ['web/**/*.spec.{ts,tsx}'] },
});
