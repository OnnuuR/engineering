import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Manometre sıvısının düğmeleri (radyo) */
export const pickLiquid = (page: Page, name: 'Su' | 'Yağ' | 'Cıva'): Promise<void> =>
  page.locator('.controls').getByRole('radio', { name, exact: true }).check({ force: true });

/** Okuma tablosunun satırı, başlığının başıyla */
export const cellOf = (page: Page, heading: string): Locator =>
  page.locator('.readout tbody tr').filter({ has: page.getByRole('rowheader', { name: heading }) }).locator('td');

export const MANOMETRE: ConceptFixture = {
  key: 'manometre',
  url: '/makine/akiskanlar-mekanigi/akiskan-statigi/manometreler/',
  topicUrl: '/makine/akiskanlar-mekanigi/akiskan-statigi/',
  id: 'me.fluid-mechanics.fluid-statics.manometers',
  sim: 'manometer',
  title: 'Manometreler',
  viewChunk: /\/_astro\/ManometerView\.[^/]+\.js$/,
  gate: { correct: 'Daha yüksek', wrong: 'Daha düşük', correctId: 'yuksek' },
  sliders: [/Tanktaki gazın basıncı/, /Açık kolun eğimi/],
  // Gösteri gazın basıncını artırır: iki yüzey ayrılır.
  demo: { value: '2', valueText: /^havanınkinden 2,0\skPa yüksek$/ },
  liveProbe: 'h',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'İkinciye', exact: true }).click();
      await quiz.getByRole('button', { name: 'Olduğu gibi kalır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Hava akarken', exact: true }).click();
    },
    wrong: ['Üçüncüye', 'Dörtte birine iner', 'İkisinde de eşit'],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'sol-yukari', card: 'pipet' },
  taskAsk: false,
  presets: { calm: 'Cıvalı manometre', alert: null },
  advanced: false,
  states: [
    {
      // Yatık kolda 2 kPa'lık su sığmaz: çizgi, ölçü ve dalgıç kalkar, tablo okuma yazmaz.
      name: 'sıvı açık uçtan taşarken',
      async reach(page) {
        await slider(page, MANOMETRE, 1).fill('30');
        await expect(cellOf(page, 'Durum')).toHaveText('Sıvı açık uçtan taşıyor');
        await expect(cellOf(page, 'Yüzeylerin düşey farkı')).toHaveText('—');
      },
    },
    {
      // En düşük basınç, en hafif sıvı, en yatık kol: soldaki yüzey açık kolun ağzından da yukarıdadır.
      name: 'tank emişteyken, yağla ve en yatık kolla',
      async reach(page) {
        await slider(page, MANOMETRE).fill('-3');
        await pickLiquid(page, 'Yağ');
        await slider(page, MANOMETRE, 1).fill('10');
        await expect(cellOf(page, 'Yüzeylerin düşey farkı')).toHaveText(/^382,3\smm$/);
        await expect(cellOf(page, 'Eğik kol boyunca uzunluk')).toHaveText('—');
      },
    },
  ],
  // Kapının cevabı gazın basıncının yönüdür; cümle cetvelin nasıl basınç ölçtüğünü sorar.
  lede: { forbidden: ['yüksek', 'düşük', 'aynı', 'gaz', 'tank', 'yüzey', 'alçak', 'sütun'], asks: 'cetvelle ölçülür?' },
  units: /\d\u202f(?:mm|kPa|kg\/m³)(?!\p{L})/u,
  legend: [
    /^Su$/,
    /^Yağ$/,
    /^Cıva$/,
    /^Yatay çizgi: aynı sıvıda aynı düzey, iki dalgıcın göstergesi aynı$/,
    /^h: iki yüzeyin düşey farkı$/,
    /^L: aynı fark, eğik kol boyunca$/,
  ],
  tableEnd: 'Durum',
};
