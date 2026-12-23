import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Çizimin altındaki eksen düğmeleri (radyo): ok yola (n-t) ya da radara (r-θ) göre bölünür. */
export const splitBy = (page: Page, name: 'Yola göre: n\u2011t' | 'Radara göre: r\u2011θ'): Promise<void> =>
  page.locator('.view .axes').getByRole('radio', { name, exact: true }).check({ force: true });

export const EGRISEL: ConceptFixture = {
  key: 'egrisel',
  url: '/makine/dinamik/nokta-kinematigi/egrisel-hareket/',
  topicUrl: '/makine/dinamik/nokta-kinematigi/',
  id: 'me.dynamics.particle-kinematics.curvilinear-components',
  sim: 'curvilinear',
  title: 'Eğrisel Hareket: n\u2011t ve r\u2011θ Bileşenleri',
  // Kuş bakışı yol, araba, radar ve üç gösterge.
  viewChunk: /\/_astro\/CurvilinearView\.[^/]+\.js$/,
  gate: { correct: 'Artı', wrong: 'Sıfır', correctId: 'arti' },
  sliders: [/Yoldaki konum/, /Sürat/, /Teğetsel ivme/],
  // Gösteri arabayı radarın önüne getirir.
  demo: { value: '40', valueText: /^40\sm, düz yolda$/ },
  liveProbe: 'omega',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^0,5\sm\/s²$/ }).click();
      await quiz.getByRole('button', { name: /^5\sm\/s²$/ }).click();
      await quiz.getByRole('button', { name: /^Merkeze doğru 18\sm\/s²$/ }).click();
    },
    wrong: [/^0\sm\/s²$/, 'Bu verilerle bulunamaz', 'Sıfır, çünkü r değişmiyor'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'fren', card: 'viraj-fren' },
  taskAsk: false,
  presets: { calm: 'Radarın önü', alert: null },
  advanced: false,
  states: [
    {
      // Virajın sonunda, en hızlı ve gazda: enine gölge tuvalin üst kenarına en çok burada yaklaşır.
      name: 'virajın sonunda gazda, r-θ eksenlerinde',
      async reach(page) {
        await splitBy(page, 'Radara göre: r\u2011θ');
        await slider(page, EGRISEL, 0).fill('142');
        await slider(page, EGRISEL, 1).fill('16');
        await slider(page, EGRISEL, 2).fill('4');
        await expect(page.locator('.readout tbody td').last()).toHaveText(/^7,55\sm\/s²$/);
      },
    },
    {
      name: 'virajda frende, n-t eksenlerinde',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Virajda fren', exact: true }).click();
        await expect(page.locator('.view .axes').getByRole('radio', { name: 'Yola göre: n\u2011t' })).toBeChecked();
        await expect(page.locator('.readout tbody td').last()).toHaveText(/^5,38\sm\/s²$/);
      },
    },
  ],
  // Kapının seçenekleri (sıfır, eksi, artı) ve gerekçeleri; cümle yalnızca ivmenin nereden okunacağını sorar.
  lede: { forbidden: ['sıfır', 'eksi', 'artı', 'azal', 'türev', 'dön'], asks: 'hangisinden okursun?' },
  units: /\d\u202f(?:m\/s²?|rad\/s|km\/h|m)(?!\p{L})/u,
  legend: [/^Arabanın ivmesi: tek ok$/, /^Teğetsel parça$/, /^Normal parça$/, /^Radyal parça$/, /^Enine parça$/, /^Taralı: radarın r̈ okuması$/],
  tableEnd: 'Toplam ivme a',
};
