import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const SINIR_ISI: ConceptFixture = {
  key: 'sinir-isi',
  url: '/makine/termodinamik/birinci-yasa/sinir-isi/',
  topicUrl: '/makine/termodinamik/birinci-yasa/',
  id: 'me.thermodynamics.first-law.boundary-work',
  sim: 'boundarywork',
  title: 'Sınır İşi',
  viewChunk: /\/_astro\/BoundaryworkView\.[^/]+\.js$/,
  gate: { correct: 'Önce genişleyen silindir', wrong: 'İkisi eşit iş yapar', correctId: 'once-genisleyen' },
  sliders: [/Yüksek basınçta genişleme payı/, /Bitiş hacmi/, /Başlangıç basıncı/],
  demo: { value: '0', valueText: /^%0$/ },
  liveProbe: 'p2',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'B: yalnızca onun pistonu ilerliyor', exact: true }).click();
      await quiz.getByRole('button', { name: /^30\skJ$/ }).click();
      await quiz.getByRole('button', { name: 'Yükte ve itilen havada: dışarı geçti', exact: true }).click();
    },
    wrong: ["A: basıncı B'ninkinin beş katı", /^0\skJ$/, 'Gazın içinde: iş olarak depolandı'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'az-genisleme', card: 'motor' },
  taskAsk: false,
  presets: { calm: 'Önce genişle', alert: null },
  advanced: false,
  states: [
    {
      // En az iş: tek, kırpılmış bir karo; çiviler birbirine en yakın.
      name: 'en az iş',
      async reach(page) {
        await slider(page, SINIR_ISI).fill('0');
        await slider(page, SINIR_ISI, 1).fill('0.15');
        await slider(page, SINIR_ISI, 2).fill('200');
        await expect(page.locator('.readout tbody td').first()).toHaveText(/^6,7\skJ$/);
      },
    },
    {
      // En çok iş: on iki bütün karo, çubuk dolu.
      name: 'en çok iş',
      async reach(page) {
        await slider(page, SINIR_ISI).fill('100');
        await slider(page, SINIR_ISI, 1).fill('0.3');
        await slider(page, SINIR_ISI, 2).fill('600');
        await expect(page.locator('.readout tbody td').first()).toHaveText(/^120,0\skJ$/);
      },
    },
  ],
  lede: { forbidden: ['yol', 'eşit', 'aynı', 'alan', 'önce', 'farklı', 'fark et'], asks: 'yapılan işi hesaplayabilir mi?' },
  units: /\d\u202f(?:kPa|kJ|m³)(?!\p{L})/u,
  legend: [/^Karo: 100\skPa × 0,1\sm³ = 10\skJ iş$/, /^Boş karo: en üst yola göre eksik kalan iş$/, /^En üst yol: önce genişle, sonra soğut$/, /^Sabit sıcaklıktaki yol$/],
  tableEnd: 'Bitiş P2, V2',
};
