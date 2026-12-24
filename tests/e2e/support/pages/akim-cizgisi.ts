import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const AKIM: ConceptFixture = {
  key: 'akim-cizgisi',
  url: '/makine/akiskanlar-mekanigi/akis-kinematigi/akim-cizgisi/',
  topicUrl: '/makine/akiskanlar-mekanigi/akis-kinematigi/',
  id: 'me.fluid-mechanics.kinematics.streamlines',
  sim: 'streakline',
  title: 'Akım Çizgisi',
  // Tepeden bakılan harita: baca, duman, ilk topun yolu, akım çizgileri ve rüzgâr günlüğü.
  viewChunk: /\/_astro\/StreaklineView\.[^/]+\.js$/,
  gate: { correct: 'Önce kuzeye ↑, sonra doğuya →', wrong: 'Önce doğuya →, sonra kuzeye ↑', correctId: 'kuzey-dogu' },
  sliders: [/Geçen süre/, /Rüzgârın döndüğü açı/],
  // Gösteri zamanı 20. saniyeye ilerletir.
  demo: { value: '20', valueText: /^20,0\ss, ikinci rüzgâr esiyor$/ },
  liveProbe: 'length',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Boya çizgisinden ayrı bir yoldan' }).click();
      await quiz.getByRole('button', { name: 'Suyun öğlen hangi yöne aktığını' }).click();
      await quiz.getByRole('button', { name: 'Rüzgâr orada yön değiştirdi' }).click();
    },
    wrong: ['Boya çizgisi boyunca ilerleyerek', 'Suyun akşam hangi yöne aktığını', 'Akım çizgileri orada kesişiyor'],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'fotograf', card: 'yangin' },
  taskAsk: false,
  presets: { calm: 'Sabit rüzgâr', alert: null },
  advanced: false,
  states: [
    {
      // Duman kendi üstüne katlanır, ilk top bacanın üstündedir: yazıların en sıkıştığı durum.
      name: 'rüzgâr geri dönmüş, ilk top bacada',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Rüzgâr geri döner', exact: true }).click();
        await expect(slider(page, AKIM, 1)).toHaveValue('180');
        await expect(page.locator('.readout tbody td').nth(3)).toHaveText(/^0,0\sm$/);
      },
    },
    {
      name: 'zaman başa alınmış: henüz duman yok',
      async reach(page) {
        await slider(page, AKIM, 0).fill('0');
        await expect(page.locator('.readout tbody td').last()).toHaveText('henüz yok');
      },
    },
  ],
  // Kapının seçenekleri yönler ve sıradır; cümle yalnızca çizginin neyin resmi olduğunu sorar.
  lede: { forbidden: ['kuzey', 'doğu', 'önce', 'sonra', 'köşe', 'ters', 'eski'], asks: 'bu çizgi neyin resmidir' },
  units: /\d\u202f(?:m\/s|m|s)(?!\p{L})/u,
  legend: [/^İz çizgisi: bacadan çıkan bütün toplar, yani duman$/, /^Soluk toplar: ilk rüzgârda çıkanlar$/, /^Yörünge: ilk topun yolu$/, /^Akım çizgileri: şu anki rüzgâr$/],
  tableEnd: 'Üç çizgi',
};
