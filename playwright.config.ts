import { defineConfig, devices } from '@playwright/test';

const PORT = 4321;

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
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'tr-TR',
    trace: 'off',
  },
  projects: [
    { name: 'masaustu', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobil', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `pnpm preview --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
