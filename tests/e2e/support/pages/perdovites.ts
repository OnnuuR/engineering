import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const PERDOVITES: ConceptFixture = {
  key: 'perdovites',
  url: '/makine/akiskanlar-mekanigi/sinir-tabaka-ve-dis-akis/perdovites/',
  topicUrl: '/makine/akiskanlar-mekanigi/sinir-tabaka-ve-dis-akis/',
  id: 'me.fluid-mechanics.external-flow.stall',
  sim: 'stall',
  title: 'Perdövites ve Kritik Hücum Açısı',
  viewChunk: /\/_astro\/StallView\.[^/]+\.js$/,
  gate: { correct: 'Artar', wrong: 'Azalır', correctId: 'artar' },
  sliders: [/Hücum açısı/, /Serbest akım hızı/],
  demo: { value: '12', valueText: /^burun 12° yukarı$/ },
  liveProbe: 'alpha',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Kanat dönüşte kritik açıyı aşmıştır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Girebilir: kanadı kritik açıyı aşabilir', exact: true }).click();
      await quiz.getByRole('button', { name: "Yalnızca 10°'de", exact: true }).click();
    },
    wrong: [/^Gerçek hızı 30\sm\/s'nin altına inmiştir$/, 'Giremez: duracak bir motoru yoktur', 'İkisinde de'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'yavas-ucus', card: 'donus' },
  taskAsk: false,
  presets: { calm: 'Kritik açı', alert: null },
  advanced: false,
  states: [
    {
      // Veter akışa paralel: ok yok, iplikler yatık; bu açıda ağırlığı taşıyan hız da yok.
      name: 'hücum açısı sıfırken',
      async reach(page) {
        await slider(page, PERDOVITES).fill('0');
        await expect(page.locator('.readout tbody td').nth(5)).toHaveText('yok');
      },
    },
    {
      // En büyük açı, en büyük hız: dokuz iplik ayakta, ok ağırlık çizgisinin çok üstünde.
      name: 'en büyük açıda, en hızlı havada',
      async reach(page) {
        await slider(page, PERDOVITES).fill('20');
        await slider(page, PERDOVITES, 1).fill('50');
        await expect(page.locator('.readout tbody td').first()).toHaveText(/^1475\sN\/m$/);
      },
    },
  ],
  lede: { forbidden: ['kritik', 'kopar', 'ayrıl', 'iplik', 'yapış', 'taşıma'], asks: 'kanadın üstündeki havaya ne olur?' },
  units: /\d\u202f(?:N\/m|m\/s|kg\/m³|km\/h|m²|N|m)(?!\p{L})/u,
  legend: [
    /^Yatan iplik: akış yapışık$/,
    /^Kalkan iplik: akış kopuk \(biçimi şematik\)$/,
    /^Ayrılma noktası$/,
    /^Taşıma: ok ve katsayı eğrisi$/,
    /^Ağırlık: taşıma okunun yetişeceği çizgi$/,
    /^Gelen hava, hızı V$/,
  ],
  tableEnd: 'Veter, hava yoğunluğu',
};
