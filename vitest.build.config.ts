import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Derleme katmanının testleri (`pnpm test:dist`): gerçek içerik koleksiyonunu ve derlenmiş
 * `dist/**\/*.html` sayfalarını okur. `pnpm build`den sonra koşar; `dist/` yoksa ya da kaynaktan
 * eskiyse koşu açık bir iletiyle düşer (`tests/build/support/require-dist.ts`).
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Şema `astro:content`i içe aktarır; birim testleriyle aynı karşılık kullanılır.
      'astro:content': fileURLToPath(new URL('./tests/unit/stubs/astro-content.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/build/**/*.test.ts'],
    globalSetup: ['tests/build/support/require-dist.ts'],
    // Sayfa testleri bütün durum ızgarasını tarar; gerekçe: vitest.config.ts.
    testTimeout: 30_000,
  },
});
