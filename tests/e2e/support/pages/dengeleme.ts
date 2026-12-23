import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Dengeleme: takılan ağırlığın düğmeleri (radyo). */
export const pickWeight = (page: Page, name: string): Promise<void> =>
  page.locator('.controls').getByRole('radio', { name, exact: true }).check({ force: true });

/** Okuma tablosunun satırı */
const row = (page: Page, label: RegExp): Locator =>
  page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const DENGELEME: ConceptFixture = {
  key: 'dengeleme',
  url: '/makine/makine-teorisi/makine-dinamigi/dengeleme/',
  topicUrl: '/makine/makine-teorisi/makine-dinamigi/',
  id: 'me.theory-of-machines.machine-dynamics.balancing',
  sim: 'balancing',
  title: 'Dengeleme: Statik ve Dinamik',
  viewChunk: /\/_astro\/BalancingView\.[^/]+\.js$/,
  gate: { correct: 'İkisini zıt yönlere çeker', wrong: 'Çekmez, birbirlerini götürürler', correctId: 'zit' },
  sliders: [/Dönme hızı/, /İki fazlalığın arasındaki açı/],
  // Gösteri duran rotoru hızlandırır.
  demo: { value: '3000', valueText: /^3000\sd\/dk$/ },
  // Gövdedeki tek canlı değer bir fazlalığın çekişidir; kapının cevabı (yatakların çekişi) canlı yazılmaz.
  liveProbe: 'pull',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^360\sN$/ }).click();
      await quiz.getByRole('button', { name: 'Yalnızca uzun silindir', exact: true }).click();
      await quiz.getByRole('button', { name: 'Karşı yana, sol uca', exact: true }).click();
    },
    wrong: [/^120\sN$/, 'Hiçbiri, ikisi de dengeli', 'Karşı yana, sağ uca'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'tek-agirlik', card: 'vantilator' },
  taskAsk: false,
  presets: { calm: 'Dik açıda, iki ağırlık', alert: null },
  advanced: false,
  states: [
    {
      // Aralığın en büyük çekişi: oklar en uzundur, iki fazlalık uçtan bakışta üst üstedir.
      name: 'fazlalıklar aynı yanda, en yüksek hızda',
      async reach(page) {
        await slider(page, DENGELEME).fill('3000');
        await slider(page, DENGELEME, 1).fill('0');
        await pickWeight(page, 'Ağırlık yok');
        await expect(row(page, /Her yataktaki çekiş/)).toHaveText(/^493,5\sN$/);
        await expect(row(page, /Statik denge/)).toHaveText('yok');
      },
    },
    {
      name: 'iki ağırlıkla dengelenmişken',
      async reach(page) {
        await slider(page, DENGELEME, 1).fill('105');
        await pickWeight(page, 'İki ağırlık, disklerde');
        await expect(row(page, /Dinamik denge/)).toHaveText('var');
        await expect(row(page, /İki yatağın çekişi arasındaki açı/)).toHaveText('—');
      },
    },
  ],
  lede: { forbidden: ['zıt', 'çift', 'yatak', 'dönerken', 'sars', 'aynı', 'yetmez', 'moment'], asks: 'yeter mi?' },
  units: /\d\u202f(?:d\/dk|N|N·m|g|mm)(?!\p{L})/u,
  legend: [
    /^Fazlalık: her diskte 50\sg, eksenden 100\smm uzakta\. Dolu daire sol diskte, halka sağ diskte$/,
    /^Taktığın dengeleme ağırlığı\. Dolu kare solda ya da ortada, boş kare sağda$/,
    /^Milin yatağı çekişi\. Ok, yandan görünen düşey parçasıdır; soluk şeridin yarısı ve yatakta yazan sayı çekişin tamamıdır$/,
    /^Kütle merkezi\. Eksenden kaçıklığı çok büyütülmüştür$/,
    /^Hareket 100 kat yavaşlatılmıştır$/,
  ],
  tableEnd: 'Her yataktaki çekiş R',
  unmodeled: [{ at: 'predict.prompt', token: '50 g', why: 'bir fazlalığın kütlesi rotorun sabitidir (ROTOR.excess), büyüklük değildir; sayfanın derleme testi hesaplar' }],
};
