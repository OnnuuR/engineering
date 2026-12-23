import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const MOODY: ConceptFixture = {
  key: 'moody',
  url: '/makine/akiskanlar-mekanigi/boru-akisi/reynolds-sayisi-ve-moody-diyagrami/',
  topicUrl: '/makine/akiskanlar-mekanigi/boru-akisi/',
  id: 'me.fluid-mechanics.pipe-flow.reynolds-moody',
  sim: 'moody',
  title: 'Reynolds Sayısı ve Moody Diyagramı',
  viewChunk: /\/_astro\/MoodyView\.[^/]+\.js$/,
  gate: { correct: 'Hemen hemen değiştirmez', wrong: 'Yine yaklaşık üçte bir artırır', correctId: 'degismez' },
  sliders: [/Duvarın pürüzü/, /Akış hızı/],
  demo: { value: '0.26', valueText: /^0,26\smm$/ },
  liveProbe: 'relRough',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Laminer kalır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yalnızca suda', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yaklaşık 8 katına çıkar', exact: true }).click();
    },
    wrong: ['Türbülanslı olur', 'İkisinde de', 'Biraz azalır'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'yavas', card: 'musluk' },
  taskAsk: false,
  // Aralıklar geçiş bölgesine düşmez, model her durumda geçerlidir: hiçbir ayar uyarı açmaz.
  presets: { calm: 'Su, çelik boru', alert: null },
  advanced: false,
  states: [
    {
      // En küçük çevrintiler, en ince tabaka, en büyük basınç farkı.
      name: 'hızlı su, en pürüzlü boru',
      async reach(page) {
        await page.getByRole('radio', { name: 'Su' }).check({ force: true });
        await slider(page, MOODY, 1).fill('4');
        await slider(page, MOODY).fill('0.3');
        await expect(page.locator('.readout tbody td').last()).toHaveText(/^52,1\skPa$/);
      },
    },
    {
      name: 'yavaş yağ, pürüzsüz boru',
      async reach(page) {
        await page.getByRole('radio', { name: 'Yağ' }).check({ force: true });
        await slider(page, MOODY, 1).fill('0.5');
        await slider(page, MOODY).fill('0');
        await expect(page.locator('.readout tbody td').nth(2)).toHaveText('tüm kesit');
      },
    },
  ],
  lede: { forbidden: ['pürüz', 'pas', 'hız', 'kat ', '64', 'sayısı', 'laminer'], asks: 'huyu ne belirler, fatura nereden okunur?' },
  units: /\d\u202f(?:kPa|m\/s|mm)(?!\p{L})/u,
  legend: [/^Çevrintisiz, sakin akış$/, /^Pürüz$/, /^Pürüzün sakin tabakadan taşan kısmı$/, /^Bu akışın noktası$/, /^Geçiş bölgesi: tek bir f yok$/],
  tableEnd: 'Basınç farkı Δp',
};
