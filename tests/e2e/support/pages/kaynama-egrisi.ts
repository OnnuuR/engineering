import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const BOILING: ConceptFixture = {
  key: 'boiling',
  url: '/makine/isi-transferi/kaynama-ve-yogusma/kaynama-egrisi/',
  topicUrl: '/makine/isi-transferi/kaynama-ve-yogusma/',
  id: 'me.heat-transfer.boiling-condensation.boiling-curve',
  sim: 'boiling',
  title: 'Kaynama Eğrisi',
  viewChunk: /\/_astro\/BoilingView\.[^/]+\.js$/,
  gate: { correct: "150\u202f°C'deki", wrong: "300\u202f°C'deki", correctId: 'ilik' },
  // Her kipte tek kaydırıcı görünür; ısıtıcının gücü (`q`) öbür kiptedir ve açılışta gizlidir.
  sliders: [/Sıcaklık fazlası/],
  demo: { value: '200', valueText: /^200\s°C$/ },
  liveProbe: 'surface',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Azalır, tepe yapar, yine azalır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Su aynı kalır, taban ısınır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Eskisinden çok sıcak, film altında', exact: true }).click();
    },
    wrong: ['Parça soğuyana dek sürekli azalır', 'İkisi de biraz ısınır', 'Eski sıcaklığında, kabarcıklar altında'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'tepe', card: 'su-verme' },
  taskAsk: false,
  presets: { calm: 'Tek tek kabarcıklar', alert: 'Yanma' },
  advanced: false,
  states: [
    {
      // Tepenin hemen altı: en çok kabarcık.
      name: 'eğrinin tepesinde',
      async reach(page) {
        await slider(page, BOILING).fill('20');
        await expect(page.locator('.readout tbody td').nth(1)).toHaveText(/^1118\s/);
      },
    },
    {
      // Güç kipi: sıçrama okları, erime uyarısı, öbür kaydırıcı.
      name: 'güç kipinde, film koluna sıçramışken',
      async reach(page) {
        await page.getByRole('radio', { name: 'Isıtıcının gücünü' }).check({ force: true });
        await page.getByRole('slider', { name: /Isıtıcının verdiği akı/ }).fill('1500');
        await expect(page.locator('.alerts .alert')).toContainText('Yanma');
      },
    },
  ],
  lede: { forbidden: ['örtü', 'film', 'tepe', 'azal', 'damla', 'düş'], asks: 'suya geçen ısı nasıl değişir?' },
  units: /\d\u202f(?:kW\/m²|°C)(?!\p{L})/u,
  legend: [/^Kaynama eğrisi; kesikli bölümü yaklaşık$/, /^Yüzeyin şu anki noktası$/, /^Sıçrama: yalnızca gücü ayarlarken$/],
  tableEnd: 'En düşük akı q_m',
};
