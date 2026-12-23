import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Volan: okuma tablosunun satırı. */
const volanRow = (page: Page, label: RegExp): Locator =>
  page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const VOLAN: ConceptFixture = {
  key: 'volan',
  url: '/makine/makine-teorisi/makine-dinamigi/volan/',
  topicUrl: '/makine/makine-teorisi/makine-dinamigi/',
  id: 'me.theory-of-machines.machine-dynamics.flywheel',
  sim: 'flywheel',
  title: 'Volan',
  viewChunk: /\/_astro\/FlywheelView\.[^/]+\.js$/,
  gate: { correct: '2\u202fkW olmalı', wrong: '20\u202fkW olmalı', correctId: 'ortalama' },
  sliders: [/Volanın atalet momenti/, /Vuruştan önceki hız/, /Bir vuruşun işi/],
  demo: { value: '80', valueText: /^80\skg·m²$/ },
  // Gövdedeki canlı değerler I ve δ'dır; kapının cevabı (motorun gücü) canlı yazılmaz.
  liveProbe: 'fluctuation',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Azalır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Aynı kalır', exact: true }).click();
      await quiz.getByRole('button', { name: '60 parça', exact: true }).click();
    },
    wrong: ['Artar', 'İki katına çıkar', '120 parça'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'agir-vurus', card: 'motor' },
  taskAsk: false,
  presets: { calm: 'Büyük volan', alert: null },
  advanced: false,
  states: [
    {
      // Aralığın en çok yavaşlayan volanı: seviye en alttadır, yazıları deponun tabanına yaklaşır.
      name: 'en küçük ve en yavaş volanda, en ağır vuruşta',
      async reach(page) {
        await slider(page, VOLAN).fill('20');
        await slider(page, VOLAN, 1).fill('200');
        await slider(page, VOLAN, 2).fill('3');
        await expect(volanRow(page, /Vuruşun sonundaki hız/)).toHaveText(/^124,0\sd\/dk$/);
        await expect(volanRow(page, /Hız dalgalanması/)).toHaveText('%46,9');
      },
    },
    {
      // Aralığın en az yavaşlayan volanı: depo dolu ve en geniş, iki seviye üst üste gibidir.
      name: 'en büyük ve en hızlı volanda, en hafif vuruşta',
      async reach(page) {
        await slider(page, VOLAN).fill('100');
        await slider(page, VOLAN, 1).fill('300');
        await slider(page, VOLAN, 2).fill('1');
        await expect(volanRow(page, /Vuruşun sonundaki hız/)).toHaveText(/^297,3\sd\/dk$/);
        await expect(volanRow(page, /Hız dalgalanması/)).toHaveText('%0,9');
      },
    },
  ],
  lede: { forbidden: ['ortalama', 'sakla', 'depo', 'enerji', 'gücü', 'kw', 'küçük', 'onda bir'], asks: 'ne işe yarar?' },
  units: /\d\u202f(?:d\/dk|kJ|kW|kg)(?!\p{L})/u,
  legend: [
    /^Volan ve deposu: tabanı I, derinliği hızın karesi, suyu saklanan enerji$/,
    /^Vuruş ve volandan aldığı kova; güç grafiğinde de alan enerjidir$/,
    /^Motor ve verdiği güç$/,
    /^Hareket 4 kat yavaşlatılmıştır$/,
  ],
  tableEnd: 'Motorun gücü P',
  unmodeled: [
    { at: 'predict.options[2].label', token: '0,2 kW', why: 'yanlış seçenek: vuruşta motorun kendisinin verdiği 0,2 kJ, güç sanılınca' },
    { at: 'predict.options[2].feedback', token: '0,2 kJ', why: "0,2 kW'lık motorun bir saniyede koyduğu enerji; sayfanın derleme testi hesaplar" },
  ],
};
