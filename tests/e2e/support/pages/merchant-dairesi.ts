import { expect, type Page } from '@playwright/test';
import { openAdvanced, quizOf, slider, type ConceptFixture } from '../fixture';

/** Tablonun sondan dördüncü satırı: bileşke, yani dairenin çapı. */
const resultant = (page: Page) => page.locator('.readout tr', { has: page.locator('.symbol', { hasText: /^R$/ }) }).locator('td');

export const MERCHANT: ConceptFixture = {
  key: 'merchant',
  url: '/makine/imal-usulleri/talasli-imalat/merchant-dairesi/',
  topicUrl: '/makine/imal-usulleri/talasli-imalat/',
  id: 'me.manufacturing.machining.merchant-circle',
  sim: 'merchant',
  title: 'Merchant Dairesi ve Talaş Oluşumu',
  // Dik kesme sahnesi ve Merchant dairesi.
  viewChunk: /\/_astro\/MerchantView\.[^/]+\.js$/,
  gate: { correct: 'Azalır', wrong: 'Değişmez', correctId: 'azalir' },
  sliders: [/Talaş açısı/, /sürtünme katsayısı/, /Kesilmemiş talaş kalınlığı/],
  // Gösteri takım yüzünü 15° geriye yatırır.
  demo: { value: '15', valueText: /^15°$/ },
  liveProbe: 'phi',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^1300\sN$/ }).click();
      await quiz.getByRole('button', { name: 'Yarısı kadardır', exact: true }).click();
      await quiz.getByRole('button', { name: "Talaş açısını 0°'ye indirmek", exact: true }).click();
    },
    wrong: [/^1700\sN$/, 'Aynı boydadır', "Talaş açısını 20°'ye çıkarmak"],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'kuvvet', card: 'karbur' },
  taskAsk: false,
  // Aralık geçerlilik sınırının içinde kalır: hiçbir durumda uyarı yoktur.
  presets: { calm: 'Kuru kesme', alert: null },
  advanced: true,
  states: [
    {
      // En büyük daire ve en kalın talaş; talaş açısı eksi.
      name: 'en büyük dairede',
      async reach(page) {
        await slider(page, MERCHANT, 0).fill('-5');
        await slider(page, MERCHANT, 1).fill('0.9');
        await expect(slider(page, MERCHANT, 0)).toHaveAttribute('aria-valuetext', 'eksi 5°');
        await expect(resultant(page)).toHaveText(/^\s*4464\sN\s*$/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // En küçük daire: oklara ad sığmaz, değerler tabloda durur.
      name: 'en küçük dairede',
      async reach(page) {
        await openAdvanced(page);
        await page.locator('.controls').getByRole('radio', { name: /^200\sMPa$/ }).check({ force: true });
        await slider(page, MERCHANT, 0).fill('20');
        await slider(page, MERCHANT, 1).fill('0.4');
        await slider(page, MERCHANT, 2).fill('0.2');
        await expect(resultant(page)).toHaveText(/^\s*248\sN\s*$/);
      },
    },
  ],
  // Kapının seçenekleri (artar, azalır, değişmez) ve neyin değiştiği; cümle daireyi sorar.
  lede: { forbidden: ['artar', 'azal', 'değiş', 'düş', 'büyü', 'küçül', 'talaş açısı', 'yatık'], asks: 'neden?' },
  units: /\d\u202f(?:mm|N|MPa)(?!\p{L})/u,
  legend: [
    /^R: takımın talaşa uyguladığı kuvvet$/,
    /^F_c kesme yönünde, F_t itme: ona dik$/,
    /^F_s kayma düzlemi boyunca, F_n ona dik$/,
    /^F takım yüzü boyunca sürtünme, N ona dik$/,
  ],
  tableEnd: 'Talaş oranı r',
};
