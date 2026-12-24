import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const OTTO: ConceptFixture = {
  key: 'otto',
  url: '/makine/termodinamik/guc-cevrimleri/otto-ve-diesel-cevrimleri/',
  topicUrl: '/makine/termodinamik/guc-cevrimleri/',
  id: 'me.thermodynamics.power-cycles.otto-diesel-cycles',
  sim: 'ottodiesel',
  title: 'Otto ve Diesel Çevrimleri',
  viewChunk: /\/_astro\/OttodieselView\.[^/]+\.js$/,
  gate: { correct: 'Otto', wrong: 'Diesel', correctId: 'otto' },
  // İlki gösterinin oynattığıdır; sayfada Otto'nunki üsttedir.
  sliders: [/Diesel'in sıkıştırma oranı/, /Otto'nun sıkıştırma oranı/, /Alınan ısı/],
  demo: { value: '10', valueText: /^10$/ },
  liveProbe: 't2D',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Aynı kalır', exact: true }).click();
      await quiz.getByRole('button', { name: "A'nınki", exact: true }).click();
      await quiz.getByRole('button', { name: 'Yakıtın püskürtüldüğü an', exact: true }).click();
    },
    wrong: ['Daha çok olur', 'Eşittir', 'Bujinin kıvılcım verdiği an'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'az-sikisma', card: 'benzinli' },
  taskAsk: false,
  presets: { calm: 'Tipik oranlar, az ısı', alert: null },
  advanced: false,
  states: [
    {
      // En yüksek basınç, en uzun duvar.
      name: 'iki oran da en büyükken, en çok ısıda',
      async reach(page) {
        await slider(page, OTTO, 1).fill('12');
        await slider(page, OTTO).fill('22');
        await slider(page, OTTO, 2).fill('1200');
        await expect(page.locator('.readout tbody td').nth(10)).toHaveText(/^9,93\sMPa$/);
      },
    },
    {
      // En kısa çatı, en alçak duvar: iki çevrim en uzakta.
      name: 'Otto en az, Diesel en çok sıkışırken, en az ısıda',
      async reach(page) {
        await slider(page, OTTO, 1).fill('6');
        await slider(page, OTTO).fill('22');
        await slider(page, OTTO, 2).fill('400');
        await expect(page.locator('.readout tbody td').nth(3)).toHaveText('%68,9');
      },
    },
  ],
  lede: { forbidden: ['otto', 'oran', 'eşit', 'üstün', 'daha verimli', 'duvar', 'çatı'], asks: 'verimi değiştirir mi?' },
  units: /\d\u202f(?:kJ\/kg|°C|kPa|K)(?!\p{L})/u,
  legend: [
    /^Alınan ısı q_g: Otto'da dik duvar, Diesel'de düz çatı$/,
    /^Net iş w_net: siluetin alanı; çubuktaki payı verimdir$/,
    /^Atılan ısı q_ç$/,
    /^Cetvel: en büyük hacim r eşit dilimdir, hava ilkine sıkışır$/,
    /^Kesikli çizgi Diesel, sürekli çizgi Otto$/,
  ],
  tableEnd: 'Kesme oranı r_k',
};
