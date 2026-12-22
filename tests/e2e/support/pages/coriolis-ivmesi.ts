import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Oluk ya da serbest disk düğmeleri (radyo). */
export const pickOption = (page: Page, name: string | RegExp): Promise<void> =>
  page.locator('.controls').getByRole('radio', { name, exact: true }).check({ force: true });

export const CORIOLIS: ConceptFixture = {
  key: 'coriolis',
  url: '/makine/dinamik/bagil-hareket/coriolis-ivmesi/',
  topicUrl: '/makine/dinamik/bagil-hareket/',
  id: 'me.dynamics.relative-motion.coriolis-acceleration',
  sim: 'coriolis',
  title: 'Coriolis İvmesi',
  // Dönen tabla, oluktaki blok ya da serbest disk.
  viewChunk: /\/_astro\/CoriolisView\.[^/]+\.js$/,
  gate: { correct: 'Değişmez', wrong: 'Artar', correctId: 'degismez' },
  sliders: [/Merkezden uzaklık/, /Merkez doğrusundaki hız/, /Tablanın açısal hızı/],
  // Gösteri bloğu dışa yürütür.
  demo: { value: '0.8', valueText: /^0,80\sm$/ },
  liveProbe: 'centripetal',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Dolarken suya verilen küçük dönme', exact: true }).click();
      await quiz.getByRole('button', { name: 'Hiçbir şey; dönen, bakan kişidir', exact: true }).click();
      await quiz.getByRole('button', { name: /^1,5\skatı$/ }).click();
    },
    wrong: ["Dünya'nın kendi çevresinde dönmesi", 'Coriolis kuvveti; diski yana çeker', /^4,5\skatı$/],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'ters', card: 'cark' },
  taskAsk: false,
  presets: { calm: 'Eşit ivmeler', alert: null },
  advanced: true,
  states: [
    {
      // En uzun Coriolis oku en dıştaki blokta: tuvalin kenarına en çok burada yaklaşır.
      name: 'en dışta, en büyük hızlarda',
      async reach(page) {
        await slider(page, CORIOLIS, 0).fill('0.9');
        await slider(page, CORIOLIS, 1).fill('0.8');
        await slider(page, CORIOLIS, 2).fill('2.25');
        await expect(page.locator('.readout tbody td').first()).toHaveText(/^3,60\sm\/s²$/);
      },
    },
    {
      name: 'oluk kaldırılmışken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Oluğu kaldır', exact: true }).click();
        await expect(page.locator('.readout tbody th').first()).toHaveText(/Diske etkiyen yatay kuvvet/);
        await expect(page.locator('.readout tbody td').first()).toHaveText(/^0,00\sN$/);
      },
    },
  ],
  // Kapının seçenekleri (artar, azalır, değişmez, sıfır) ve neyin değiştiği; cümle yan itişi neyin belirlediğini sorar.
  lede: { forbidden: ['değiş', 'aynı', 'artar', 'azal', 'sıfır', 'uzak', 'hızlan'], asks: 'büyüklüğünü ne belirler?' },
  units: /\d\u202f(?:rad\/s|m\/s²?|N|kg|m)(?!\p{L})/u,
  legend: [
    /^Coriolis ivmesi 2ωv: iki eşit yarı, v döner ve ωr değişir$/,
    /^Küçük hız okları: soluk şimdiki, beyaz az sonraki$/,
    /^Merkezcil ivme ω²r$/,
    /^Sabit gözlemcinin gördüğü iz$/,
    /^Tablanın üstünde kalan iz$/,
  ],
  tableEnd: 'Yan duvarın kuvveti N',
};
