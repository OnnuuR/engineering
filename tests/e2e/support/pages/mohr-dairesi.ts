import { expect, type Locator, type Page } from '@playwright/test';
import { symbolText } from '@/lib/symbols';
import { openAdvanced, quizOf, slider, type ConceptFixture } from '../fixture';

/** Mohr sayfasının değer tablosunda bir satırın değeri (simgesinin kaynaktaki yazımıyla bulunur). */
const mohrRow = (page: Page, symbol: string): Locator =>
  page.locator('.readout tr', { has: page.locator('.symbol', { hasText: new RegExp(`^${symbolText(symbol)}$`) }) }).locator('td');

export const MOHR: ConceptFixture = {
  key: 'mohr',
  url: '/makine/mukavemet/gerilme-donusumu/mohr-dairesi/',
  topicUrl: '/makine/mukavemet/gerilme-donusumu/',
  id: 'me.mechanics-of-materials.stress-transformation.mohrs-circle',
  sim: 'mohr',
  title: 'Mohr Dairesi',
  // Yedinci simülasyon: dönen gerilme elemanı ve Mohr dairesi.
  viewChunk: /\/_astro\/MohrView\.[^/]+\.js$/,
  gate: { correct: "45°'de, 50\u202fMPa", wrong: 'Yalnızca çekiliyor, kayma yok', correctId: 'kirkbes' },
  sliders: [/Elemanın dönme açısı/, /x yüzünde normal gerilme/, /Uygulanan kayma gerilmesi/],
  demo: { value: '45', valueText: /^saat yönünün tersine 45°$/ },
  liveProbe: 'twoTheta',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Saat yönünün tersine 35° döndürürüm', exact: true }).click();
      await quiz.getByRole('button', { name: /^Normal 50\sMPa, kayma 30\sMPa$/ }).click();
      await quiz.getByRole('button', { name: /^60\sMPa kayma, normal gerilme yok$/ }).click();
    },
    wrong: ['Saat yönünün tersine 70° döndürürüm', /^Normal 0\sMPa, kayma 30\sMPa$/, /^60\sMPa normal gerilme, kayma yok$/],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'asal', card: 'mil' },
  taskAsk: false,
  // Model her durumda kesindir: hiçbir hazır ayarda uyarı yoktur.
  presets: { calm: 'Saf kayma', alert: null },
  advanced: true,
  states: [
    {
      // En büyük daire ve tablonun en uzun değerleri: iki uçta zıt işaretli yük ve eksi kayma.
      name: 'en büyük dairede',
      async reach(page) {
        await openAdvanced(page);
        await slider(page, MOHR, 1).fill('-100');
        await slider(page, MOHR, 2).fill('-50');
        await page.getByRole('slider', { name: /y yüzünde normal gerilme/ }).fill('100');
        await slider(page, MOHR).fill('167');
        await expect(mohrRow(page, 'R')).toHaveText(/^\s*112\sMPa\s*$/);
        await expect(mohrRow(page, 'σ_{x′}')).toHaveText(/^\s*−68\sMPa\s*$/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // Daire bir noktadır: açı tanımsız yazılır.
      name: '"Her yönde eşit çekme" hazır ayarı',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Her yönde eşit çekme', exact: true }).click();
        await expect(mohrRow(page, 'R')).toHaveText(/^\s*0\sMPa\s*$/);
        await expect(mohrRow(page, 'θ_p')).toHaveText(/tanımsız/);
      },
    },
  ],
  // Kapının sorduğu büyüklük, açı ve değer; cümle yalnızca kareyi döndürmeyi anlatır.
  lede: { forbidden: ['kayma', '45', '50', 'yarı', 'çekil'], asks: 'tek bir çizimde görebilir misin?' },
  units: /\d\u202fMPa(?!\p{L})/u,
  legend: [/^Normal gerilme: ok boyu gerilmeyle orantılı$/, /^Kayma gerilmesi: yüz boyunca$/, /^Dönüş: elemanda θ, dairede 2θ; boş halka θ = 0$/],
  tableEnd: 'σ₁ düzleminin açısı θ_p',
};
