import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** İki frekansı (log₁₀ ile) ve duvar sayısını ayarlar, tablonun ilk iki hücresini (dB, genlik oranı) bekler. */
async function tune(page: Page, [omega, corner]: readonly [string, string], walls: 'Bir duvar' | 'İki duvar', db: RegExp, ratio: string): Promise<void> {
  for (const [index, value] of [omega, corner].entries()) await slider(page, BODE, index).fill(value);
  await page.locator('label.segment', { hasText: walls }).click();
  await expect(page.locator('.readout tbody td').nth(0)).toHaveText(db);
  await expect(page.locator('.readout tbody td').nth(1)).toHaveText(ratio);
}

export const BODE: ConceptFixture = {
  key: 'bode',
  url: '/makine/sistem-dinamigi-ve-kontrol/frekans-cevabi/bode-diyagrami/',
  topicUrl: '/makine/sistem-dinamigi-ve-kontrol/frekans-cevabi/',
  id: 'me.control.frequency-response.bode-plot',
  sim: 'bode',
  title: 'Bode Diyagramı',
  viewChunk: /\/_astro\/BodeView\.[^/]+\.js$/,
  gate: { correct: 'Onda birine iner', wrong: 'Yarısına iner', correctId: 'onda' },
  sliders: [/Girişin açısal frekansı/, /Köşe frekansı/],
  // Kaydırıcının değeri log₁₀ω'dır; ekran okuyucu frekansı duyar.
  demo: { value: '2', valueText: /^100\srad\/s$/ },
  // Gövdedeki tek canlı değer duvarın zaman sabitidir; gösteri onu değiştirmez, kapının sorduğu genliği de söylemez.
  liveProbe: 'tau',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: '100\u00a0katı', exact: true }).click();
      await quiz.getByRole('button', { name: '3\u202fkPa', exact: true }).click();
      await quiz.getByRole('button', { name: 'Onda bir genlikte, girişle birlikte', exact: true }).click();
    },
    wrong: [/^3\skatı$/, /^0\skPa$/, 'Onda bir genlikte, girişe zıt'],
  },
  flashcards: 4,
  fadedFields: 3,
  unlock: { task: 'duzlugu-uzat', card: 'algilayici' },
  taskAsk: false,
  // Model bütün aralıkta geçerlidir: hiçbir ayar uyarı vermez.
  presets: { calm: 'Tam köşede', alert: null },
  advanced: false,
  states: [
    { name: 'en hızlı dalga, en kalın iki duvar', reach: (page) => tune(page, ['2', '0'], 'İki duvar', /^−80,0\sdB$/, '0,00010') },
    { name: 'en yavaş dalga, en ince duvar', reach: (page) => tune(page, ['-1', '1'], 'Bir duvar', /^0,0\sdB$/, '1,00') },
  ],
  // Cevabın ve çeldiricilerin sözcükleri; cümle yalnızca ne kadar kısıldığını sorar.
  lede: { forbidden: ['onda', 'yarı', 'yüzde', 'yirmi', 'db', 'desibel', 'genli', 'basamak', ' kat'], asks: 'ne kadar kısar?' },
  units: /\d\u202f(?:rad\/s|dB|s|Hz|kPa)(?!\p{L})/u,
  legend: [
    /^Genlik eğrisi, çıkış dalgası ve çıkış çubuğu$/,
    /^Giriş dalgası, çıkıştaki soluk eşi ve giriş çubuğu$/,
    /^Köşe frekansı ve köşeli yaklaşık çizim \(kesikli\)$/,
    /^Duvar: kalınlığı zaman sabitiyle orantılı$/,
  ],
  tableEnd: 'Bir duvarın zaman sabiti τ',
};
