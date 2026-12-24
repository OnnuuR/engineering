import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const CARNOT: ConceptFixture = {
  key: 'carnot',
  url: '/makine/termodinamik/ikinci-yasa/carnot-cevrimi/',
  topicUrl: '/makine/termodinamik/ikinci-yasa/',
  id: 'me.thermodynamics.second-law.carnot-cycle',
  sim: 'carnot',
  title: 'Carnot Çevrimi ve T-s Diyagramı',
  viewChunk: /\/_astro\/CarnotView\.[^/]+\.js$/,
  gate: { correct: 'Yaklaşık yarısını', wrong: 'Yaklaşık onda dokuzunu', correctId: 'yarisi' },
  sliders: [/Soğuk kaynağın sıcaklığı/, /Sıcak kaynağın sıcaklığı/, /Bir çevrimde alınan ısı/],
  demo: { value: '300', valueText: /^300\sK$/ },
  liveProbe: 'ds',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: "%21'den %38'e çıkar", exact: true }).click();
      await quiz.getByRole('button', { name: 'Olamaz: aldığı entropi içinde birikirdi', exact: true }).click();
      await quiz.getByRole('button', { name: "B: A'nın gücü çok küçüktür", exact: true }).click();
    },
    wrong: ["%80'den %90'a çıkar", 'Olabilir: sürtünme yoksa kayıp da yoktur', 'A: yakıttan daha çok iş alıyor'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'az-isi', card: 'santral' },
  taskAsk: false,
  presets: { calm: 'Buhar santrali', alert: null },
  advanced: false,
  states: [
    {
      // En alçak iş alanı, en geniş dikdörtgen.
      name: '"Yakın sıcaklıklar" ve en çok ısı',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Yakın sıcaklıklar', exact: true }).click();
        await slider(page, CARNOT, 2).fill('1200');
        await expect(page.locator('.readout tbody td').nth(1)).toHaveText(/^218\skJ$/);
      },
    },
    {
      // En dar ve en yüksek dikdörtgen, en yüksek verim, eksi °C.
      name: 'en yüksek verimde',
      async reach(page) {
        await slider(page, CARNOT).fill('200');
        await slider(page, CARNOT, 1).fill('1000');
        await slider(page, CARNOT, 2).fill('600');
        await expect(page.locator('.readout tbody td').first()).toHaveText('%80');
      },
    },
  ],
  lede: { forbidden: ['yarı', 'onda', 'tamam', 'bütün', 'sürtün', 'sıcaklık', '°c'], asks: 'ne kadarını kurtarabilirdi?' },
  units: /\d\u202f(?:kJ(?:\/K)?|K|°C)(?!\p{L})/u,
  legend: [/^Alınan ısı Q_H: 1-2 çizgisinin altındaki bütün alan$/, /^İş W: çevrimin içi$/, /^Atılan ısı Q_L: alttaki şerit$/],
  tableEnd: 'Entropi değişimi ΔS',
};
