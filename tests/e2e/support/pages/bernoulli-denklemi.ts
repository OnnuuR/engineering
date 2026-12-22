import { expect } from '@playwright/test';
import { openAdvanced, quizItem, quizOf, slider, submit, type ConceptFixture } from '../fixture';

export const BERNOULLI: ConceptFixture = {
  key: 'bernoulli',
  url: '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.bernoulli-equation',
  sim: 'venturi',
  title: 'Bernoulli Denklemi',
  viewChunk: /\/_astro\/VenturiView\.[^/]+\.js$/,
  gate: { correct: 'Azalır', wrong: 'Artar', correctId: 'azalir' },
  sliders: [/Boğaz kesit alanı/, /Giriş hızı/],
  // Gösteri boğazı 20 cm²'ye daraltır.
  demo: { value: '20', valueText: /^20,0\scm²$/ },
  liveProbe: 'v2',
  quiz: {
    total: 4,
    numeric: true,
    /** Canlı maddenin cevabı sorudaki alan oranından hesaplanır. */
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /Azalır; çünkü/ }).click();
      const prompt = await quizItem(page, 2).locator('.prompt').innerText();
      const ratio = Number(/=\s*([\d,]+)/.exec(prompt)?.[1]?.replace(',', '.'));
      await submit(quizItem(page, 2).getByRole('textbox'), String(ratio * ratio).replace('.', ','));
      await quiz.getByRole('button', { name: 'Sıkıştırılamaz akış', exact: true }).click();
      await quiz.getByRole('button', { name: /Giriş ile boğaz arasındaki/ }).click();
    },
    wrong: [/^Artar; çünkü/, 'Daimi akış', /^Hız arttığı için/],
  },
  flashcards: 7,
  fadedFields: 2,
  unlock: { task: 'cap-yari', card: 'venturimetre' },
  // Hızlı hava: vakum ve sıkıştırılabilirlik, iki uyarı; 1280x800'de bölme ekranın altına taşar.
  taskAsk: true,
  presets: { calm: 'Düz boru', alert: 'Hızlı hava' },
  advanced: true,
  states: [
    {
      // En uzun uyarılar ve tablodaki üstü çizili hücreler ile gizli "(model geçersiz)" metinleri.
      name: 'kavitasyon ve kalıcı kayıp uyarıları açıkken',
      async reach(page) {
        await slider(page, BERNOULLI, 1).fill('6');
        await slider(page, BERNOULLI, 0).fill('2');
        await openAdvanced(page);
        await page.getByRole('checkbox', { name: /Gerçek akışkan/ }).check();
        await expect(page.locator('.alerts .alert--bad')).toBeVisible();
        await expect(page.locator('.alerts .alert')).toHaveCount(2);
        await expect(page.locator('.alerts')).toContainText('Kalıcı kayıp hesaplanamıyor.');
      },
    },
    {
      name: 'sıkıştırılabilirlik uyarısı açıkken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Hızlı hava', exact: true }).click();
        await expect(page.locator('.alerts .alert--warn')).toBeVisible();
      },
    },
  ],
  // Kapının üç seçeneği ve doğru cevabın metinlerdeki eş anlamlısı.
  lede: { forbidden: ['artar', 'azalır', 'değişmez', 'düşer'], asks: 'basıncına ne olur?' },
  units: /\d (?:kPa|Pa|m\/s)/,
  legend: [/^mavi: statik basınç/, /^turuncu: hız ve dinamik basınç$/, /^taralı: atmosfer basıncının altı/, /^gri taralı: kalıcı kayıp$/],
  tableEnd: 'Toplam',
};
