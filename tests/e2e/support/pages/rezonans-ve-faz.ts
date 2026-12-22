import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Rezonans: okuma tablosunun satırı. */
const rezonansRow = (page: Page, label: RegExp): Locator =>
  page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const REZONANS: ConceptFixture = {
  key: 'rezonans',
  url: '/makine/mekanik-titresimler/zorlanmis-titresim/rezonans-ve-faz/',
  topicUrl: '/makine/mekanik-titresimler/zorlanmis-titresim/',
  id: 'me.vibrations.forced.resonance-and-phase',
  sim: 'resonance',
  title: 'Rezonans ve Faz',
  viewChunk: /\/_astro\/ResonanceView\.[^/]+\.js$/,
  gate: { correct: 'Küçük genlikle, kuvvete zıt yönde', wrong: 'Büyük genlikle, kuvvetle aynı yönde', correctId: 'zit' },
  sliders: [/Frekans oranı/, /Sönüm oranı/],
  // Gösteri frekansı rezonansın içinden geçirir ve kapının sorduğu üç katta durur.
  demo: { value: '3', valueText: /^3,00$/ },
  // Gövdedeki canlı değerler r ve 1/(2ζ)'dır; kapının cevabı (M ve φ) canlı yazılmaz.
  liveProbe: 'r',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^12,5\skatı$/ }).click();
      await quiz.getByRole('button', { name: 'Gecikmenin çeyrek tur olduğu frekans', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yaklaşık beşte birine düşer', exact: true }).click();
    },
    wrong: ['Sonsuz katı', 'Gecikmenin sıfır olduğu frekans', 'Yaklaşık iki katına çıkar'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'buyut', card: 'camasir' },
  taskAsk: false,
  presets: { calm: 'Tam rezonans', alert: null },
  advanced: false,
  states: [
    {
      // En büyük genlik: en küçük sönüm, r = 1.
      name: 'en hafif sönümle doğal frekansta',
      async reach(page) {
        await slider(page, REZONANS).fill('1');
        await slider(page, REZONANS, 1).fill('0.1');
        await expect(rezonansRow(page, /^\s*Genlik oranı/)).toHaveText('5,00');
        await expect(rezonansRow(page, /Faz açısı/)).toHaveText('90°');
      },
    },
    {
      name: '"Ağır sönüm" hazır ayarı (tepe yok)',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Ağır sönüm', exact: true }).click();
        await expect(rezonansRow(page, /Eğrinin tepesi/)).toHaveText('tepe yok');
        await expect(rezonansRow(page, /^\s*Genlik oranı/)).toHaveText('0,91');
      },
    },
  ],
  // Doğru cevabın (küçük genlikle, zıt) ve iki yanlışın sözcükleri; cümle yalnızca itişlerin sıklaştığını söyler.
  lede: { forbidden: ['zıt', 'ters yön', 'küçü', 'büyü', 'birlikte', 'azal', 'genlik'], asks: 'salıncak ne yapar?' },
  units: /\d\u202f(?:rad\/s|N\/m|N|mm|kg)(?!\p{L})/u,
  legend: [/^Kuvvet F: ok ve uzun ibre$/, /^Kütlenin yer değiştirmesi x:/, /^Faz açısı φ:/, /^Kesikli dikey çizgi: doğal frekans/],
  tableEnd: 'r = 1 iken genlik oranı 1/(2ζ)',
};
