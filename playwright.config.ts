import { defineConfig, devices } from '@playwright/test';

/**
 * Önizleme, geliştirme sunucusundan (4321) ayrı bir kökende çalışır. Servis
 * çalışanı kökene bağlıdır; aynı port kullanılsaydı önizlemede kurulan
 * çalışan `pnpm dev` isteklerine eski derlemeyi sunardı.
 * `E2E_PORT` yalnızca aynı makinede birden çok çalışma ağacı test edilirken gerekir.
 */
const PORT = Number(process.env.E2E_PORT ?? 4322);

/**
 * Uçtan uca testler derlenmiş siteye karşı çalışır (`pnpm build` sonrası).
 * Geliştirme sunucusu değil önizleme sunucusu kullanılır: servis çalışanı ve
 * statik çıktı gerçek yayın ortamıyla aynıdır.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Yeniden denemede geçen test de işi kırar: kararsız test yeşil görünürse yarış fark edilmeden
  // birikir. Yeniden deneme yine de kalır; aşağıdaki izi o üretir.
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'tr-TR',
    // CI'da başarısız test bir kez yeniden denenir. İz yalnızca yeniden denemede kaydedilir:
    // ikinci denemede geçen (kararsız) testin izi geçen denemeye aittir; başarısız ilk denemeden
    // ekran görüntüsü ile `error-context.md` kalır. Hepsi `test-results/` altına yazılır ve iş
    // çıktısı olarak saklanır.
    trace: process.env.CI ? 'on-first-retry' : 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Bir test yalnızca masaüstünde koşar; telefonda koşması etiketle istenir (`MOBIL`, `YALNIZ_MOBIL`,
    // tests/e2e/support/test.ts). Etiketi unutulan test bir projede koşar: biraz kapsam yitirilir,
    // koşu süresi ikiye katlanmaz.
    { name: 'masaustu', use: { ...devices['Desktop Chrome'] }, grepInvert: /@yalniz-mobil/ },
    { name: 'mobil', use: { ...devices['Pixel 7'] }, grep: /@mobil|@yalniz-mobil/ },
  ],
  webServer: {
    // `--ignore-lock`: Astro 7 bazı kabuklarda önizlemeyi arka plana alıp ön
    // plandaki süreci bitirir; Playwright bunu çökmüş sunucu sayar.
    command: `pnpm exec astro preview --port ${PORT} --ignore-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
