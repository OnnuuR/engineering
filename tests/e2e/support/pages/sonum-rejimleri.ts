import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** İki kaydırıcıyı doldurur ve tabloda rejimi, taşmayı ve kapanma süresini bekler. */
async function release(page: Page, zeta: string, wn: string, [regime, over, closing]: readonly [string, string | RegExp, RegExp]): Promise<void> {
  await slider(page, SONUM_REJIMLERI, 0).fill(zeta);
  await slider(page, SONUM_REJIMLERI, 1).fill(wn);
  const cells = page.locator('.readout tbody td');
  await expect(cells.nth(0)).toHaveText(regime);
  await expect(cells.nth(1)).toHaveText(over);
  await expect(cells.nth(4)).toHaveText(closing);
}

export const SONUM_REJIMLERI: ConceptFixture = {
  key: 'sönüm rejimleri',
  url: '/makine/mekanik-titresimler/serbest-titresim/sonum-rejimleri/',
  topicUrl: '/makine/mekanik-titresimler/serbest-titresim/',
  id: 'me.vibrations.free.damping-regimes',
  sim: 'doorcloser',
  title: 'Sönüm Rejimleri',
  viewChunk: /\/_astro\/DoorcloserView\.[^/]+\.js$/,
  gate: { correct: 'Uzar', wrong: 'Kısalır', correctId: 'uzar' },
  sliders: [/Sönüm oranı/, /Doğal açısal frekans/],
  demo: { value: '3', valueText: /^3,00$/ },
  // Gövdedeki tek canlı değer sönüm oranıdır; süre ve taşma canlı yazılmaz.
  liveProbe: 'zeta',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Öbür yana geçer: ζ yarıya indi', exact: true }).click();
      await quiz.getByRole('button', { name: /^4\ss'de, 20°$/ }).click();
      await quiz.getByRole('button', { name: 'Azaltırım, ζ 1 olana dek', exact: true }).click();
    },
    wrong: ['Öbür yana geçmez: sönümleyici yerinde', /^5\ss'de, 20°$/, 'Artırırım, ζ 5 olana dek'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'cabuk', card: 'ibre' },
  taskAsk: false,
  // Model bütün aralıkta geçerlidir: hiçbir ayar uyarı vermez.
  presets: { calm: 'Az sönümlü', alert: null },
  advanced: false,
  states: [
    {
      // En çok taşma, en çok tepe yazısı, en sık yelpaze
      name: 'en az sönüm ve en hızlı salınım',
      reach: (page) => release(page, '0.1', '3', ['az sönümlü', '66°', /^9,58\ss$/]),
    },
    {
      // Kapanma anı zaman ekseninin dışında
      name: 'en çok sönüm ve en yavaş yay',
      reach: (page) => release(page, '3', '1', ['aşırı sönümlü', 'yok', /^17,02\ss$/]),
    },
  ],
  // Cevabın ve çeldiricilerin sözcükleri; cümle yalnızca ayarın ne olacağını sorar.
  lede: { forbidden: ['uza', 'kısa', 'aynı', 'geç kapan', 'yavaş', 'kritik', 'artır', 'azalt', 'kat'], asks: 'sönümleyicisini nasıl ayarlarsın?' },
  units: /\d\u202f(?:rad\/s|s)(?!\p{L})/u,
  legend: [/^Açık yan: her çizgi kapının 0,5\ss sonraki yeri$/, /^Öbür yan: kapı çerçeveyi geçti$/, /^5°'den az açık: kapanmış sayılır$/, /^Kritik sönümle \(ζ = 1\) aynı kapı$/],
  tableEnd: 'Kritik sönümle kapanma',
};
