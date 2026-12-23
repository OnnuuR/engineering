import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Tepedeki bloğun bağlantısını seçer; yerel radyo düğmesi görünmezdir, etiketine basılır. */
export async function chooseLink(page: Page, name: 'Yok' | 'Kilitli' | 'Serbest'): Promise<void> {
  await page.locator('.controls .segment', { hasText: name }).click();
  await expect(page.getByRole('radio', { name, exact: true })).toBeChecked();
}

/** Okuma tablosunun satırı */
const row = (page: Page, label: RegExp): Locator =>
  page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const AYARLI_KUTLE: ConceptFixture = {
  key: 'ayarlı kütle',
  url: '/makine/mekanik-titresimler/zorlanmis-titresim/ayarli-kutle-sonumleyici/',
  topicUrl: '/makine/mekanik-titresimler/zorlanmis-titresim/',
  id: 'me.vibrations.forced.tuned-mass-damper',
  sim: 'tmd',
  title: 'Ayarlı Kütle Sönümleyici',
  viewChunk: /\/_astro\/TmdView\.[^/]+\.js$/,
  gate: { correct: 'Kayan blokla: salınırken kuleyi çeker', wrong: 'Kilitli blokla: ağırlığı kuleyi tutar', correctId: 'kayan' },
  sliders: [/^Ayar oranı/, /^Frekans oranı/],
  // Gösteri bloğu kulenin temposuna ayarlar.
  demo: { value: '0.98', valueText: /^0,98$/ },
  // Gövdedeki tek canlı değer ayar oranıdır; genlikler ve çekiş canlı yazılmaz.
  liveProbe: 'f',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'En üst kata: kulenin en çok oynadığı yerdir', exact: true }).click();
      await quiz.getByRole('button', { name: 'Solda: kuleyi rüzgâra karşı çekiyor', exact: true }).click();
      await quiz.getByRole('button', { name: 'Büyür: bloğun kendi frekansı düştü', exact: true }).click();
    },
    wrong: ['En üst kata: ağırlığı kuleyi aşağı bastırır', 'Ortada: durarak kuleyi dengeliyor', 'Değişmez: bloğun kütlesi hâlâ aynı'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'tepe', card: 'hat' },
  taskAsk: false,
  // Model bütün aralıkta geçerlidir: hiçbir ayar uyarı vermez.
  presets: { calm: 'Ayarlı blok', alert: null },
  advanced: false,
  states: [
    {
      name: 'blok yokken (üç okuma yok)',
      async reach(page) {
        await chooseLink(page, 'Yok');
        await expect(row(page, /^\s*Bloğun genlik oranı/)).toHaveText('blok yok');
        await expect(row(page, /^\s*Kulenin genlik oranı/)).toHaveText('25,0');
      },
    },
    {
      // Kulenin en büyük genliği: tepe alçalmamış, sola kaymıştır.
      name: 'kilitli blok, en kötü frekans',
      async reach(page) {
        await chooseLink(page, 'Kilitli');
        await slider(page, AYARLI_KUTLE, 1).fill('0.99');
        await expect(row(page, /^\s*Kulenin genlik oranı/)).toHaveText('25,3');
      },
    },
  ],
  // Cevabın ve çeldiricilerin sözcükleri; cümle yalnızca bloğun orada olduğunu ve kulenin yanında küçük kaldığını söyler.
  lede: { forbidden: ['durdur', 'azal', 'denge', 'tut', 'zıt', 'ters', 'ayar', 'yay', 'kay', 'hafif'], asks: 'ne işe yarar?' },
  units: /\d\u202f(?:rad\/s|kN|kg|Hz|mm|ton|m|s)(?!\p{L})/u,
  legend: [
    /^Kule: tepesinin gidip geldiği aralık, genlik oranı ve eğrisi$/,
    /^Blok: gidip geldiği aralık ve kuleyi çekişi$/,
    /^Aynı rüzgârda bloksuz kule; iki çentik, blok kilitliyken$/,
    /^Rüzgârın kuvveti$/,
    /^Kesikli dikey çizgi: kulenin doğal frekansı \(r\s=\s1\)$/,
  ],
  tableEnd: 'Kule, en kötü frekansta',
};
