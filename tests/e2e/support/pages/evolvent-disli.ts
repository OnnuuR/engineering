import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const INVOLUTE: ConceptFixture = {
  key: 'evolvent',
  url: '/makine/makine-elemanlari/disli-carklar/evolvent-disli/',
  topicUrl: '/makine/makine-elemanlari/disli-carklar/',
  id: 'me.machine-design.gears.involute-gears',
  sim: 'involute',
  title: 'Evolvent Dişli ve Kavrama Hattı',
  // Kavrayan iki dişli ve kavrama hattı.
  viewChunk: /\/_astro\/InvoluteView\.[^/]+\.js$/,
  gate: { correct: 'Değişmez', wrong: 'Büyür', correctId: 'degismez' },
  sliders: [/Eksen aralığı sapması/, /Küçük dişlinin diş sayısı/, /Büyük dişlinin diş sayısı/],
  // Gösteri milleri 2 mm ayırır.
  demo: { value: '2', valueText: /^2,0\smm$/ },
  liveProbe: 'angle',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^940\sN$/ }).click();
      await quiz.getByRole('button', { name: "Yüzde 40'ında", exact: true }).click();
      await quiz.getByRole('button', { name: 'Motor yüzde 2 yavaş dönüyor', exact: true }).click();
    },
    wrong: [/^1000\sN$/, 'Hiçbirinde', 'Miller uzaklaştı, oran büyüdü'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'oran', card: 'zincir' },
  taskAsk: false,
  presets: { calm: 'Kavramanın sınırı', alert: null },
  advanced: true,
  states: [
    {
      // Kavrama oranı 1'in altında: oran yazılmaz, uyarı çıkar.
      name: 'dişler arada boşta kalırken',
      async reach(page) {
        await slider(page, INVOLUTE, 0).fill('4');
        await expect(page.locator('.alerts .alert--bad')).toBeVisible();
        await expect(page.locator('.readout tbody td').first()).toHaveText('—');
      },
    },
    {
      name: 'ip çizimi',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'İpi göster', exact: true }).click();
        await expect(page.locator('.legend[data-sim-key] li').first()).toHaveText('Gergin ip: kavrama hattı');
      },
    },
  ],
  // Kapının seçenekleri (büyür, küçülür, değişmez, dalgalanır) ve neyin değiştiği; cümle dişin biçimini sorar.
  lede: { forbidden: ['oran', 'değiş', 'sabit', 'aynı', 'büyü', 'küçül', 'dalga', 'uzak'], asks: 'hangi biçimiyle başarır?' },
  units: /\d\u202f(?:mm|N)(?!\p{L})/u,
  legend: [/^Kavrama hattı; kalın parçası değme yolu$/, /^Dişlerin değdiği nokta$/, /^Dişin itiş yönü \(boyu kuvvet değildir\)$/, /^Temel daireler \(kesikli\)$/],
  tableEnd: 'Eksen aralığı a′',
};
