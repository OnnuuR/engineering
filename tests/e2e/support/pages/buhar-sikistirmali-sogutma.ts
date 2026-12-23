import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Laboratuvar tablosunun ilk hücresi: etkinlik katsayısı */
const cop = (page: Page) => page.locator('.readout tbody td').first();

export const SOGUTMA: ConceptFixture = {
  key: 'sogutma',
  url: '/makine/termodinamik/sogutma-cevrimleri/buhar-sikistirmali-sogutma/',
  topicUrl: '/makine/termodinamik/sogutma-cevrimleri/',
  id: 'me.thermodynamics.refrigeration-cycles.vapor-compression',
  sim: 'refrigeration',
  title: 'Buhar Sıkıştırmalı Soğutma',
  viewChunk: /\/_astro\/RefrigerationView\.[^/]+\.js$/,
  gate: { correct: 'Yükselir', wrong: 'Düşer', correctId: 'yukselir' },
  sliders: [/Yoğuşma sıcaklığı/, /Buharlaşma sıcaklığı/, /Kompresör verimi/],
  demo: { value: '35', valueText: /^35\s°C$/ },
  liveProbe: 'ty',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: '560 kJ: ikisininki birlikte', exact: true }).click();
      await quiz.getByRole('button', { name: 'Olur: 3 kJ zaten içerideydi', exact: true }).click();
      await quiz.getByRole('button', { name: 'Kompresörün çıkışında', exact: true }).click();
    },
    wrong: ['160 kJ: yalnızca kompresörünki', 'Olamaz: 2 kJ yoktan var olur', 'Kompresörün girişinde'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'az-is', card: 'isi-pompasi' },
  taskAsk: false,
  presets: { calm: 'Havadar arka yüz', alert: null },
  advanced: false,
  states: [
    {
      // En uzun yol, en kalın yeşil ok: iş neredeyse alınan ısı kadar.
      name: 'asansörün en uzun yolunda',
      async reach(page) {
        await slider(page, SOGUTMA).fill('60');
        await slider(page, SOGUTMA, 1).fill('-30');
        await slider(page, SOGUTMA, 2).fill('70');
        await expect(cop(page)).toHaveText('1,03');
      },
    },
    {
      // En kısa yol: ısı okları en kısa, simgeleri okların yanında.
      name: 'asansörün en kısa yolunda, tersinir kompresörle',
      async reach(page) {
        await slider(page, SOGUTMA).fill('30');
        await slider(page, SOGUTMA, 1).fill('0');
        await slider(page, SOGUTMA, 2).fill('100');
        await expect(cop(page)).toHaveText('7,82');
      },
    },
  ],
  lede: { forbidden: ['ısın', 'serin', 'kapı', 'elektrik', 'kompres', 'artar', 'azal'], asks: 'nasıl başarıyor?' },
  units: /\d\u202f(?:kJ(?:\/kg)?|MJ|°C)(?!\p{L})/u,
  legend: [
    /^Dolaptan alınan ısı QL: hep 100\skJ$/,
    /^Kompresörün işi W$/,
    /^Mutfağa verilen ısı QH: iki şerit birlikte$/,
    /^Akışkan \(R-134a\) dolaptan soğuk$/,
    /^Akışkan mutfaktan sıcak$/,
  ],
  tableEnd: 'Kompresör çıkışının sıcaklığı T2',
};
