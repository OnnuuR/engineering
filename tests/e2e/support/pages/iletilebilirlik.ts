import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Titreşim yalıtımı: okuma tablosunun satırı. */
const yalitimRow = (page: Page, label: RegExp): Locator =>
  page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const ILETILEBILIRLIK: ConceptFixture = {
  key: 'iletilebilirlik',
  url: '/makine/mekanik-titresimler/zorlanmis-titresim/iletilebilirlik/',
  topicUrl: '/makine/mekanik-titresimler/zorlanmis-titresim/',
  id: 'me.vibrations.forced.transmissibility',
  sim: 'isolation',
  title: 'İletilebilirlik ve Titreşim Yalıtımı',
  viewChunk: /\/_astro\/IsolationView\.[^/]+\.js$/,
  gate: { correct: 'Büyür', wrong: 'Küçülür', correctId: 'buyur' },
  // Gösteri sönümü oynatır; frekans oranı kapının sorduğu üç katta durur.
  sliders: [/Sönüm oranı/, /Frekans oranı/],
  demo: { value: '1', valueText: /^1,00$/ },
  // Gövdedeki canlı değerler ζ ve r'dir; kapının cevabı (T) canlı yazılmaz.
  liveProbe: 'zeta',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Frekansı doğal frekansın dört katıysa', exact: true }).click();
      await quiz.getByRole('button', { name: 'Artar', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yayları dört kat yumuşatırım', exact: true }).click();
    },
    wrong: ['Hiçbirinde, hep eskisinden çok titrer', /^Azalır$/, 'Yayları dört kat sertleştiririm'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'buyuten', card: 'altlik' },
  taskAsk: false,
  presets: { calm: 'Rezonans, sönüm 0,20', alert: null },
  advanced: false,
  states: [
    {
      // En büyük genlik: en küçük sönüm, eğrinin tepesi.
      name: 'en hafif sönümle eğrinin tepesinde',
      async reach(page) {
        await slider(page, ILETILEBILIRLIK).fill('0.2');
        await slider(page, ILETILEBILIRLIK, 1).fill('0.95');
        await expect(yalitimRow(page, /İletilebilirlik/)).toHaveText('2,73');
        await expect(yalitimRow(page, /Bölge/)).toHaveText('r < √2: büyütür');
      },
    },
    {
      // Nokta vidanın üstünde: tablo "1,00" yazar, bölge yine frekans oranından okunur.
      name: 'yalıtım sınırının hemen altında',
      async reach(page) {
        await slider(page, ILETILEBILIRLIK).fill('1');
        await slider(page, ILETILEBILIRLIK, 1).fill('1.4');
        await expect(yalitimRow(page, /İletilebilirlik/)).toHaveText('1,00');
        await expect(yalitimRow(page, /Bölge/)).toHaveText('r < √2: büyütür');
      },
    },
  ],
  lede: { forbidden: ['büyü', 'küçü', 'artar', 'azal', 'aynı', 'sönüm', 'rezonans'], asks: 'ne zaman işe yarar?' },
  units: /\d\u202f(?:Hz|mm|µm|rad\/s|m\/s²)(?!\p{L})/u,
  legend: [/^Zemin: genliği hep aynı/, /^Cihaz: genliği ve şimdiki sönümün T eğrisi$/, /^Soluk eğri: sönüm oranı 0,20 iken T$/, /^Vida \(r = √2, T = 1\):/],
  tableEnd: 'Eğrinin tepesi',
};
