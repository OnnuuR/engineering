import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const SUREKLILIK: ConceptFixture = {
  key: 'sureklilik',
  url: '/makine/akiskanlar-mekanigi/akis-kinematigi/sureklilik-denklemi/',
  topicUrl: '/makine/akiskanlar-mekanigi/akis-kinematigi/',
  id: 'me.fluid-mechanics.kinematics.continuity',
  sim: 'continuity',
  title: 'Süreklilik Denklemi',
  viewChunk: /\/_astro\/ContinuityView\.[^/]+\.js$/,
  gate: { correct: '2 litre', wrong: '0,5 litre', correctId: 'ayni' },
  sliders: [/Orta bölümün kesit alanı/, /^Debi/],
  // Gösteri orta bölümü 20 cm²'den 5 cm²'ye daraltır.
  demo: { value: '5', valueText: /^5,0\scm²$/ },
  // Gösteriden önce 1,00 m/s, sonra 4,00 m/s.
  liveProbe: 'v2',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Kesitleri bilinmeden söylenemez', exact: true }).click();
      await quiz.getByRole('button', { name: /^1,5\sm\/s$/ }).click();
      await quiz.getByRole('button', { name: /^Hızlanır, önünde/ }).click();
    },
    wrong: [/^A, çünkü/, /^5\sm\/s$/, /^Yavaşlar, önünde/],
  },
  flashcards: 6,
  fadedFields: 2,
  unlock: { task: 'boru-sec', card: 'boru-secimi' },
  // Su sıkışmaz: hiçbir ayarda uyarı yoktur, uyarı açan hazır ayar da yoktur (F1).
  taskAsk: false,
  presets: { calm: 'Eşit kesitler', alert: null },
  advanced: false,
  states: [
    {
      // En büyük sayılar: en çok debi, en dar orta bölüm (8,00 m/s, 40,0 cm'lik dilim).
      name: 'debi en çok ve orta bölüm en darken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Dörtte bir kesit', exact: true }).click();
        await slider(page, SUREKLILIK, 1).fill('4');
        await expect(page.locator('.readout').first()).toContainText(/8,00\sm\/s/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // Orta bölüm en geniş hâlinde: borunun en yüksek çizimi ve en kısa dilimler. Durumlar art arda
      // da ulaşılır (`layout-robustness.spec.ts`); 2 L/s önce hazır ayarla gelir.
      name: 'orta bölüm en genişken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Eşit kesitler', exact: true }).click();
        await slider(page, SUREKLILIK, 0).fill('40');
        await expect(page.locator('.readout').first()).toContainText(/0,50\sm\/s/);
      },
    },
  ],
  // Doğru cevabın sözcükleri: debi aynı kalır, su dört kat hızlanır.
  // Doğru cevabın sözcükleri: debi aynı kalır, su hızlanır.
  lede: { forbidden: ['aynı', 'eşit', 'değiş', 'korun', 'hızlan', 'dört'], asks: 'ne kadar su geçer' },
  units: /\d\u202f(?:cm²|m²|m³\/s|m\/s|L\/s|litre|mm|cm)(?!\p{L})/u,
  legend: [/^dilim: her biri/, /^işaretli dilim:/, /^izler ve oklar: hız/, /^Çizimde borunun yüksekliği kesit alanıyla orantılıdır/],
  tableEnd: 'Debi Q = A·v',
  // Kapının iki yanlış seçeneği iki yanlış kuralın sayısıdır; model onları yazmaz.
  unmodeled: [
    { at: 'predict.options[0].label', token: '0,5 litre', why: 'Debi alanla küçülseydi: 2 × 5/20.' },
    { at: 'predict.options[2].label', token: '8 litre', why: 'Debi hızla büyüseydi: 2 × 4.' },
  ],
};
