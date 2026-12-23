import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Okuma tablosunun satırı */
const splaneRow = (page: Page, label: string): Locator =>
  page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');

/** Kutbun yatay ve düşey yerini, sonra sıfırın yakınlığını kaydırıcılara yazar. */
export async function placeMarks(page: Page, sigma: number, omega: number, inverse: number): Promise<void> {
  for (const [index, value] of [inverse, sigma, omega].entries()) await slider(page, SPLANE, index).fill(String(value));
}

export const SPLANE: ConceptFixture = {
  key: 'kutuplar',
  url: '/makine/sistem-dinamigi-ve-kontrol/sistem-cevabi/kutuplar-ve-sifirlar/',
  topicUrl: '/makine/sistem-dinamigi-ve-kontrol/sistem-cevabi/',
  id: 'me.control.response.poles-and-zeros',
  sim: 'splane',
  title: 'Kutuplar ve Sıfırlar',
  viewChunk: /\/_astro\/SplaneView\.[^/]+\.js$/,
  gate: { correct: 'Önce aşağı iner, sonra oturur', wrong: 'Salınarak büyür, hiç oturmaz', correctId: 'ters' },
  sliders: [/Sıfırın yakınlığı/, /Kutbun yatay yeri/, /Kutbun düşey yeri/],
  // Gösteri yalnızca sıfırı oynatır: −2'den, haritanın dışından dolaşarak, +2'ye.
  demo: { value: '0.5', valueText: /^sıfır düşey eksenin 2,00\srad\/s sağında$/ },
  // Gösterinin oynattığı tek canlı değer: sıfırın yeri (1/z). Öbür ikisi (zaman sabiti, periyot) kutuplara bağlıdır.
  liveProbe: 'inverse',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Robotunki: düşey eksenden uzak', exact: true }).click();
      await quiz.getByRole('button', { name: 'Aynı sürede', exact: true }).click();
      await quiz.getByRole('button', { name: '× +0,2 ± j1 ve ○ −4', exact: true }).click();
    },
    wrong: ['Vincinki: merkezden daha uzak', 'Üç kat geç', '× −2 ± j8 ve ○ +1'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'cabuk-oturt', card: 'diyapazon' },
  taskAsk: false,
  presets: { calm: 'Sıfırsız −1 ± j2', alert: 'Sıfırsız +0,25 ± j2' },
  advanced: false,
  states: [
    {
      name: 'kutuplar tam düşey eksende, sıfır sağda',
      async reach(page) {
        await placeMarks(page, 0, 4, 0.5);
        await expect(page.locator('.alerts .alert--bad')).toContainText('tam düşey eksende');
        await expect(splaneRow(page, 'Oturma süresi')).toHaveText('—');
        await expect(splaneRow(page, 'İlk hareket')).toHaveText('1,24 aşağı');
      },
    },
    {
      name: 'kutuplar en sağda, sıfır yok',
      async reach(page) {
        await placeMarks(page, 0.5, 1.5, 0);
        await expect(page.locator('.alerts .alert--bad')).toContainText('düşey eksenin sağında');
        await expect(splaneRow(page, 'Sıfırın yeri')).toHaveText('sıfır yok');
        await expect(splaneRow(page, 'Son değer')).toHaveText('—');
      },
    },
    {
      name: 'en yavaş sönen cevap, uzak sıfır',
      async reach(page) {
        await placeMarks(page, -0.25, 4, -0.02);
        await expect(page.locator('.alerts')).toHaveCount(0);
        await expect(splaneRow(page, 'Sıfırın yeri')).toHaveText(/^−50,00\srad\/s$/);
        await expect(splaneRow(page, 'Zarfın zaman sabiti')).toHaveText(/^4,00\ss$/);
      },
    },
  ],
  // Cevabın ve çeldiricilerin sözcükleri; cümle yalnızca haritadaki yerin ne söylediğini sorar.
  lede: { forbidden: ['aşağı', 'ters', 'iner', 'kaçar', 'büyü', 'sağ', 'sol', 'sıfır', 'aynı'], asks: 'neyi söyler?' },
  units: /\d\u202f(?:rad\/s|Hz|s)(?!\p{L})/u,
  legend: [
    /^Kutuplar \(×\), zarf \(kesikli\) ve oturma süresi$/,
    /^Sıfır \(○\) ve cevaba katkısı$/,
    /^Basamak cevabı$/,
    /^Aynı kutuplar, sıfır yok$/,
    /^Kararlı sistemin son değeri: 1$/,
  ],
  tableEnd: 'Son değer',
  unmodeled: [
    { at: 'predict.options[1].feedback', token: '0,26 s', why: 'Dibin anı tabloda yazmaz; derleme testi modelden (reversedStart) hesaplar.' },
  ],
};
