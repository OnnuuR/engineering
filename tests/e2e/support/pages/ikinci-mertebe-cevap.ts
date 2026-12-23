import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** İki kaydırıcıyı doldurur ve tablonun ilk iki hücresini (en yüksek nokta, aşım) bekler. */
async function tune(page: Page, [omega, zeta]: readonly [string, string], peak: RegExp, overshoot: string): Promise<void> {
  for (const [index, value] of [omega, zeta].entries()) await slider(page, SECONDORDER, index).fill(value);
  await expect(page.locator('.readout tbody td').nth(0)).toHaveText(peak);
  await expect(page.locator('.readout tbody td').nth(1)).toHaveText(overshoot);
}

export const SECONDORDER: ConceptFixture = {
  key: 'ikinci mertebe',
  url: '/makine/sistem-dinamigi-ve-kontrol/sistem-cevabi/ikinci-mertebe-cevap/',
  topicUrl: '/makine/sistem-dinamigi-ve-kontrol/sistem-cevabi/',
  id: 'me.control.response.second-order-step',
  sim: 'secondorder',
  title: 'İkinci Mertebe Cevap ve Aşım',
  viewChunk: /\/_astro\/SecondorderView\.[^/]+\.js$/,
  gate: { correct: 'Aynı kalır: yalnızca tempo artar', wrong: 'Büyür: hedefe daha hızlı gelir', correctId: 'ayni' },
  sliders: [/Doğal açısal frekans/, /Sönüm oranı/],
  demo: { value: '2', valueText: /^2,00\srad\/s$/ },
  // Gövdedeki tek canlı değer oturma süresidir: gösteride 11,2 s'den 5,6 s'ye iner, kapının sorduğu aşımı söylemez.
  liveProbe: 'settling',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'ωₙ iki katına çıktı, ζ aynı kaldı', exact: true }).click();
      await quiz.getByRole('button', { name: "0,8'e indirilmeli", exact: true }).click();
      await quiz.getByRole('button', { name: '5,32\u202fm', exact: true }).click();
    },
    wrong: ['ωₙ de ζ de iki katına çıktı', "1,8'e çıkarılmalı", /^5,80\sm$/],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'ipe-degme', card: 'terazi' },
  taskAsk: false,
  // Model bütün aralıkta geçerlidir: hiçbir ayar uyarı vermez.
  presets: { calm: 'Orta sönüm', alert: null },
  advanced: false,
  states: [
    { name: 'en yavaş tempo, en az sönüm', reach: (page) => tune(page, ['1', '0.1'], /^1,73\sm$/, '%73') },
    { name: 'en hızlı tempo, en çok sönüm', reach: (page) => tune(page, ['3', '1.5'], /^1,00\sm$/, 'yok') },
  ],
  // Cevabın ve çeldiricilerin sözcükleri; cümle yalnızca aşımı neyin belirlediğini sorar.
  lede: { forbidden: ['aynı', 'hız', 'tempo', 'sönüm', 'fren', 'oran', 'değiş'], asks: 'ne belirler?' },
  units: /\d\u202f(?:rad\/s|m|s)(?!\p{L})/u,
  legend: [
    /^Drone'un izi$/,
    /^İp ve izin ipi geçen parçası \(ip drone'u durdurmaz\)$/,
    /^Hedef, ±%2 bandı ve aşım$/,
    /^Oturma süresinin bayrağı$/,
    /^Aynı ζ, ωₙ = 1\srad\/s$/,
  ],
  tableEnd: 'Oturma süresi',
};
