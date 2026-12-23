import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Üç kaydırıcıyı doldurur ve tablonun ilk iki hücresini (sıcaklık, alınan yol) bekler. */
async function dip(page: Page, [water, tau, time]: readonly [string, string, string], temp: RegExp, way: string): Promise<void> {
  for (const [index, value] of [water, tau, time].entries()) await slider(page, FIRSTORDER, index).fill(value);
  await expect(page.locator('.readout tbody td').nth(0)).toHaveText(temp);
  await expect(page.locator('.readout tbody td').nth(1)).toHaveText(way);
}

export const FIRSTORDER: ConceptFixture = {
  key: 'birinci mertebe',
  url: '/makine/sistem-dinamigi-ve-kontrol/sistem-cevabi/birinci-mertebe-cevap/',
  topicUrl: '/makine/sistem-dinamigi-ve-kontrol/sistem-cevabi/',
  id: 'me.control.response.first-order-time-constant',
  sim: 'firstorder',
  title: 'Birinci Mertebe Cevap ve Zaman Sabiti',
  viewChunk: /\/_astro\/FirstorderView\.[^/]+\.js$/,
  gate: { correct: "Yaklaşık 3,5\u202fs'de", wrong: "Yaklaşık 10,5\u202fs'de", correctId: 'ayni' },
  sliders: [/Suyun sıcaklığı/, /Zaman sabiti/, /Geçen süre/],
  demo: { value: '80', valueText: /^80\s°C$/ },
  // Gövdedeki tek canlı değer basamağın boyudur: gösteride 20'den 60 °C'ye çıkar, kapının sorduğu süreyi söylemez.
  liveProbe: 'step',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: '73\u202f°C', exact: true }).click();
      await quiz.getByRole('button', { name: '25\u202f°C', exact: true }).click();
      await quiz.getByRole('button', { name: '20\u202f°C', exact: true }).click();
    },
    wrong: [/^110\s°C$/, /^0\s°C$/, /^40\s°C$/],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'bekle', card: 'algilayici' },
  taskAsk: false,
  // Model bütün aralıkta geçerlidir: hiçbir ayar uyarı vermez.
  presets: { calm: 'Kalın termometre', alert: null },
  advanced: false,
  states: [
    {
      name: 'en büyük basamak, en yavaş termometre, son an',
      reach: (page) => dip(page, ['90', '12', '60'], /^89,5\s°C$/, '%99'),
    },
    {
      name: 'en küçük basamak, en hızlı termometre, daldırma anı',
      reach: (page) => dip(page, ['30', '2', '0'], /^20,0\s°C$/, '%0'),
    },
  ],
  // Cevabın ve çeldiricilerin sözcükleri; cümle yalnızca ne kadar bekleneceğini sorar.
  lede: { forbidden: ['aynı', 'kısa', 'uzun', 'yarı', 'kat', 'basamak', 'sabit'], asks: 'ne kadar beklemelisin?' },
  units: /\d\u202f(?:°C(?:\/s)?|s)(?!\p{L})/u,
  legend: [/^Termometrenin sıcaklığı$/, /^Aynı termometre 40\s°C'lik suda$/, /^Kalan fark: her sarkıt öncekinin %37'si boyunda$/, /^τ bayrağı ve başlangıç teğeti \(kesikli\)$/],
  tableEnd: 'Yarı yol süresi',
  unmodeled: [
    { at: 'predict.prompt', token: '30 °C', why: '40 °C’lik sudaki yolun yarısı; sıcaklık yalnızca seçilen anda bir büyüklüktür.' },
    { at: 'predict.prompt', token: '50 °C', why: '80 °C’lik sudaki yolun yarısı; sıcaklık yalnızca seçilen anda bir büyüklüktür.' },
    { at: 'predict.options[0].label', token: '10,5 s', why: 'Çeldirici: 3 × 3,5 s; model bu süreyi vermez.' },
  ],
};
