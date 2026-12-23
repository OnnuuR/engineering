import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const WORKENERGY: ConceptFixture = {
  key: 'iş-enerji',
  url: '/makine/dinamik/is-ve-enerji/is-enerji-ilkesi/',
  topicUrl: '/makine/dinamik/is-ve-enerji/',
  id: 'me.dynamics.work-energy.work-energy-principle',
  sim: 'workenergy',
  title: 'İş-Enerji İlkesi',
  // Aynı çizgide frene basan iki araba.
  viewChunk: /\/_astro\/WorkenergyView\.[^/]+\.js$/,
  gate: { correct: '49\u202fkm/h ile varır', wrong: '20\u202fkm/h ile varır', correctId: 'enerji' },
  sliders: [/Fren çizgisinden sonraki yol/, /Alttaki arabanın geliş sürati/, /Sürtünme katsayısı/],
  // Gösteri iki arabayı üsttekinin durduğu yere yürütür.
  demo: { value: '12.3', valueText: /^12,3\sm$/ },
  liveProbe: 'workLower',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^6\sm\/s$/ }).click();
      await quiz.getByRole('button', { name: /^0\sJ$/ }).click();
      await quiz.getByRole('button', { name: /^32\sm$/ }).click();
    },
    wrong: [/^8\sm\/s$/, /^60\sJ$/, /^64\sm$/],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'yari', card: 'tepki' },
  taskAsk: false,
  presets: { calm: '70 ile kuru yolda', alert: null },
  advanced: false,
  states: [
    {
      // En uzun rampa ve en geniş çubuk alanı: 90 km/h, μ = 0,40.
      name: '90 ile kaygan yolda, durmadan önce',
      async reach(page) {
        await slider(page, WORKENERGY, 1).fill('90');
        await slider(page, WORKENERGY, 2).fill('0.4');
        await slider(page, WORKENERGY, 0).fill('60');
        await expect(page.locator('.readout tbody tr').first().locator('td')).toHaveText(['durdu', /^45\skm\/h$/]);
      },
    },
    {
      name: 'alttaki engele varmadan durunca',
      async reach(page) {
        await slider(page, WORKENERGY, 1).fill('35');
        await slider(page, WORKENERGY, 0).fill('30');
        await expect(page.locator('.readout tbody tr').first().locator('td')).toHaveText(['durdu', 'durdu']);
        await expect(page.locator('.readout tbody tr').last().locator('td').last()).toHaveText('varmaz');
      },
    },
  ],
  // Kapının cevabının ölçüsü (sürat) ve gerekçesi (enerji, karesi); cümle her metrenin ne aldığını sorar.
  lede: { forbidden: ['enerji', 'sürat', 'hız', 'kare', 'eşit', 'aynı', 'yavaş', 'km/h'], asks: 'her metre arabadan ne alır?' },
  units: /\d\u202f(?:km\/h|kJ|m)(?!\p{L})/u,
  legend: [
    /^Kalan kinetik enerji: her metrede bir çubuk$/,
    /^Frenin aldığı enerji$/,
    /^Sürat: ok; her çentikte 10\skm\/h düşer$/,
    /^Engel: üstteki arabanın durduğu yer$/,
    /^İki araba aynı anda değil, aynı noktada çizilir; duran araba yerinde kalır$/,
  ],
  tableEnd: 'Engeldeki sürat',
  unmodeled: [
    { at: 'predict.options[1].label', token: '34 km/h', why: "yanlış seçenek: 70 km/h'nin, enerjiden kalan pay kadarı" },
    { at: 'predict.options[2].label', token: '20 km/h', why: 'yanlış seçenek: iki geliş süratinin farkı' },
    { at: 'predict.options[2].feedback', token: '20 km/h', why: 'üstteki durduğu anda alttakinin sürati; model zamanı değil yolu izler' },
    { at: 'predict.options[2].feedback', token: '9,8 m', why: 'o anda alttakinin engeli geçtiği yol; sayfanın derleme testi hesaplar' },
  ],
};
