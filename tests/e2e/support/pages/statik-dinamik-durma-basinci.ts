import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const UC_BASINC: ConceptFixture = {
  key: 'uc-basinc',
  url: '/makine/akiskanlar-mekanigi/bernoulli/statik-dinamik-durma-basinci/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.three-pressures',
  sim: 'venturi',
  title: 'Statik, Dinamik ve Durma Basıncı',
  // Bernoulli ile aynı simülasyon; çizim sayfa düzeyindeki `sim.view.probes` seçeneğiyle ölçme tüplerini çizer.
  viewChunk: /\/_astro\/VenturiView\.[^/]+\.js$/,
  gate: { correct: 'Aynı yükseklikte', wrong: 'Boğazdaki tüpte', correctId: 'ayni' },
  sliders: [/Boğaz kesit alanı/, /Giriş hızı/],
  // Gösteri boğazı 12,5 cm²'ye daraltır.
  demo: { value: '12.5', valueText: /^12,5\scm²$/ },
  // Gösteriden önce 2,00 m/s, sonra 8,00 m/s.
  liveProbe: 'v2',
  quiz: {
    total: 4,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^4,5\skPa$/ }).click();
      await quiz.getByRole('button', { name: /^2\sm\/s$/ }).click();
      await quiz.getByRole('button', { name: /^52\skPa$/ }).click();
      await quiz.getByRole('button', { name: 'Aynı basıncı', exact: true }).click();
    },
    wrong: [/^44\skPa$/, /^4\skatını$/],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'hiz-olc', card: 'akarsu' },
  // Hazır ayarların hiçbiri vakumda ya da kavitasyonda durmaz; uyarılar yalnızca kaydırıcıyla açılır.
  taskAsk: false,
  presets: { calm: 'Daralmasız boru', alert: null },
  advanced: false,
  states: [
    {
      // Boğazda atmosferin altı: sol tüp boş ve "Vakum" uyarısı. Durumlar art arda da ulaşılır; hız önce
      // 2 m/s'ye döner (6 m/s'de aynı boğaz kavitasyon verir).
      name: 'boğazda vakum varken',
      async reach(page) {
        await slider(page, UC_BASINC, 1).fill('2');
        await slider(page, UC_BASINC, 0).fill('6');
        await expect(page.locator('.alerts .alert')).toContainText('Vakum.');
      },
    },
    {
      // En büyük sayılar: tablodaki üstü çizili hücreler ve en uzun uyarı.
      name: 'kavitasyon uyarısı açıkken',
      async reach(page) {
        await slider(page, UC_BASINC, 1).fill('6');
        await slider(page, UC_BASINC, 0).fill('2');
        await expect(page.locator('.alerts .alert--bad')).toContainText('Kavitasyon.');
      },
    },
  ],
  // Kapının doğru cevabı ve iki yanlış seçeneğin yeri: aynı, eşit, yüksek; boğaz.
  // Doğru cevap (aynı yükseklikte) ve yanlış seçeneklerin yeri (boğaz); giriş cümlesi iki tüpü anar, kesitleri değil.
  lede: { forbidden: ['aynı', 'eşit', 'yüksek', 'boğaz'], asks: 'neyi okur' },
  units: /\d\u202f(?:kPa|Pa|m\/s|cm²|cm|m)(?!\p{L})/u,
  // Ölçme tüpleri (`sim.view.probes`): sütunlu çizimin lejantı yerine tüplerin üç maddesi.
  legend: [
    /^sol tüp, çeperdeki delik: statik basınç p$/,
    /^sağ tüp, akışa bakan uç: durma basıncı p₀; turuncu kısım ½ρv²$/,
    /^boş sol tüp: basınç atmosferin altında$/,
  ],
  tableEnd: 'Durma basıncı p₀',
};
