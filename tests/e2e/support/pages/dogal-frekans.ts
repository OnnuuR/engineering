import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Doğal frekans: okuma tablosunda satırın hücreleri (iki kütle ya da ortak değer). */
const frekansRow = (page: Page, label: RegExp): Locator =>
  page.locator('.readout tbody tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const DOGAL_FREKANS: ConceptFixture = {
  key: 'dogal-frekans',
  url: '/makine/mekanik-titresimler/serbest-titresim/dogal-frekans/',
  topicUrl: '/makine/mekanik-titresimler/serbest-titresim/',
  id: 'me.vibrations.free.natural-frequency',
  sim: 'freevib',
  title: 'Tek Serbestlik Dereceli Sistem ve Doğal Frekans',
  viewChunk: /\/_astro\/FreevibView\.[^/]+\.js$/,
  gate: { correct: 'İkisi aynı anda', wrong: 'Az çekilen', correctId: 'birlikte' },
  sliders: [/İkinci kütlenin genliği/, /^Kütle/, /Yay katsayısı/],
  demo: { value: '60', valueText: /^60\smm$/ },
  // Gösterinin değiştirdiği tek canlı değer ikinci kütlenin genliğidir; geçiş anı ve hız gövdede canlı yazılmaz.
  liveProbe: 'a',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Değişmeden kalır', exact: true }).click();
      await quiz.getByRole('button', { name: /^5,7\sHz$/ }).click();
      await quiz.getByRole('button', { name: 'Aynı kalır', exact: true }).click();
    },
    wrong: ['Dörtte birine iner', /^4\sHz$/, 'Azalır'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'sert', card: 'gitar' },
  taskAsk: false,
  presets: { calm: 'Hafif, sert', alert: null },
  advanced: false,
  states: [
    {
      // En hızlı salınım, en çok düğüm, en kısa yay
      name: 'en hafif kütle ve en sert yayla',
      async reach(page) {
        await slider(page, DOGAL_FREKANS, 1).fill('1');
        await slider(page, DOGAL_FREKANS, 2).fill('400');
        await expect(frekansRow(page, /^\s*Doğal frekans/)).toHaveText(/^3,18\sHz$/);
        await expect(frekansRow(page, /En büyük hız/)).toHaveText([/^0,40\sm\/s$/, /^1,20\sm\/s$/]);
      },
    },
    {
      name: '"Ağır, yumuşak" hazır ayarı (en büyük statik çökme)',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Ağır, yumuşak', exact: true }).click();
        await expect(frekansRow(page, /Statik çökme/)).toHaveText(/^196,2\smm$/);
        await expect(frekansRow(page, /Dengeden ilk geçiş/)).toHaveText([/^0,222\ss$/, /^0,222\ss$/]);
      },
    },
  ],
  // Doğru cevabın ve iki yanlışın sözcükleri; cümle yalnızca üç adayı sayar.
  lede: { forbidden: ['aynı', 'birlikte', 'önce', 'karekök', 'değiştirmez', 'etkilemez', 'bağlı', 'uzun sür', 'kısa'], asks: 'bu tempoyu ne belirler' },
  units: /\d\u202f(?:Hz|kg|mm|m\/s|N\/m|s)(?!\p{L})/u,
  legend: [/^Birinci kütle: genliği hep 20\smm$/, /^İkinci kütle:/, /^Denge konumundan geçiş anı$/, /^Statik çökme δ:/],
  tableEnd: 'Statik çökme δ',
};
