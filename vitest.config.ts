import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Sanal modül yalnızca Astro'nun derleme hattında var; şema testleri için karşılığı.
      'astro:content': fileURLToPath(new URL('./tests/unit/stubs/astro-content.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
