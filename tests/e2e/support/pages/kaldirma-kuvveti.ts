import { expect, type Page } from '@playwright/test';
import { openAdvanced, quizOf, slider, type ConceptFixture } from '../fixture';

/** Tablonun bir satırı, başlığıyla; başlık simgesiyle biter ("Kaldırma kuvveti F_k"). */
export const cellOf = (page: Page, heading: string) => page.locator('.readout tbody tr').filter({ has: page.getByRole('rowheader', { name: heading }) }).locator('td');

export const BUOYANCY: ConceptFixture = {
  key: 'kaldirma',
  url: '/makine/akiskanlar-mekanigi/akiskan-statigi/kaldirma-kuvveti/',
  topicUrl: '/makine/akiskanlar-mekanigi/akiskan-statigi/',
  id: 'me.fluid-mechanics.fluid-statics.buoyancy',
  sim: 'buoyancy',
  title: 'Kaldırma Kuvveti',
  // Oyuncak sandaldan suya indirilen cisim ve iki ölçü kabı.
  viewChunk: /\/_astro\/BuoyancyView\.[^/]+\.js$/,
  gate: { correct: 'Alçalır: sandal artık daha hafif', wrong: 'Değişmez: kaya zaten havuzdaydı', correctId: 'alcalir' },
  sliders: [/Cismi sandaldan suya indir/, /Cismin yoğunluğu/, /Cismin hacmi/],
  // Gösteri kayayı suya indirir ve bırakır.
  demo: { value: '100', valueText: /^cisim suya bırakılmış$/ },
  // Gösteriden önce 79,5 N, sonra 29,4 N.
  liveProbe: 'buoyancy',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Aynı kalır, su taşmaz', exact: true }).click();
      await quiz.getByRole('button', { name: 'Değişmez: su onu yine aynı kaldırır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yerini alabildiği suyun artması', exact: true }).click();
    },
    wrong: ['Yükselir, su taşar', 'Azalır: derinde su daha çok kaldırır', 'Hamurun ağırlığının azalması'],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'agir-yuzen', card: 'celik-gemi' },
  taskAsk: false,
  presets: { calm: 'Buzdağı', alert: null },
  advanced: true,
  states: [
    {
      // En uzun oklar ve en dolu ölçü kabı; sandal en derinde.
      name: 'en ağır cisim sandaldayken',
      async reach(page) {
        await slider(page, BUOYANCY, 0).fill('0');
        await slider(page, BUOYANCY, 1).fill('3000');
        await slider(page, BUOYANCY, 2).fill('4');
        await expect(cellOf(page, 'Ağırlık')).toHaveText(/^117,7\sN \(12\skg\)$/);
      },
    },
    {
      name: 'cisim ipte, tamamen sudayken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Kaya, ipte', exact: true }).click();
        await expect(cellOf(page, 'Durum')).toHaveText('Cisim ipte, tamamen suda');
      },
    },
    {
      name: 'deniz suyu seçiliyken',
      async reach(page) {
        await openAdvanced(page);
        await page.locator('label.segment', { hasText: 'Deniz suyu' }).click();
        await expect(page.locator('.segment.selected')).toHaveText('Deniz suyu');
      },
    },
  ],
  // Kapının cevabı suyun düzeyidir; cümle kaldırma kuvvetini neyin belirlediğini sorar.
  lede: { forbidden: ['düzey', 'seviye', 'hacim', 'hacmi', 'yoğun', 'ağırlı', 'yerini', 'alçal'], asks: 'ne belirler?' },
  units: /\d\u202fkg\/m³/u,
  legend: [
    /^F_k: suyun yukarı ittiği kuvvet$/,
    /^W: cismin ağırlığı \(oklar aynı ölçekte\)$/,
    /^Taralı: batan hacim V_b; cisim bu kadar suyun yerini alır$/,
    /^Kesikli çizgi: cisim sandaldayken suyun düzeyi$/,
  ],
  tableEnd: 'Durum',
};
