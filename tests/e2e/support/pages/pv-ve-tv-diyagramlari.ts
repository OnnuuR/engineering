import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const PHASECHANGE: ConceptFixture = {
  key: 'phasechange',
  url: '/makine/termodinamik/saf-maddeler/pv-ve-tv-diyagramlari/',
  topicUrl: '/makine/termodinamik/saf-maddeler/',
  id: 'me.thermodynamics.pure-substances.pv-tv-diagrams',
  sim: 'phasechange',
  title: 'P-v ve T-v Diyagramları',
  viewChunk: /\/_astro\/PhasechangeView\.[^/]+\.js$/,
  gate: { correct: 'Neredeyse tamamını', wrong: 'Yaklaşık onda birini', correctId: 'tamami' },
  sliders: [/Verilen ısı/, /Basınç/],
  demo: { value: '560', valueText: /^560\skJ\/kg$/ },
  liveProbe: 'tsat',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: "120\u202f°C'dedir, orada kalır", exact: true }).click();
      await quiz.getByRole('button', { name: "Yaklaşık 90\u202f°C'de", exact: true }).click();
      await quiz.getByRole('button', { name: "0'a yakın", exact: true }).click();
    },
    wrong: ["120\u202f°C'nin altına düşer", "Tam 100\u202f°C'de", "0,5'e yakın"],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'son-damla', card: 'tup' },
  taskAsk: false,
  // Model bütün ızgarada geçerlidir: hiçbir ayar uyarı vermez.
  presets: { calm: 'Yarısı buhar', alert: null },
  advanced: false,
  states: [
    {
      // Izgaranın en sıcak ucu ve en kısa yatay çizgi; öbür diyagram.
      name: 'P-v diyagramında, 1000 kPa kızgın buharda',
      async reach(page) {
        await page.getByRole('radio', { name: 'P-v' }).check({ force: true });
        await slider(page, PHASECHANGE, 1).fill('1000');
        await slider(page, PHASECHANGE).fill('2800');
        await expect(page.locator('.readout tbody td').first()).toHaveText('kızgın buhar');
      },
    },
  ],
  lede: { forbidden: ['hacim', 'hacm', 'kütle', '%', 'film', 'buhar'], asks: 'suda neyi değiştirir?' },
  units: /\d\u202f(?:kPa|kJ\/kg|m³\/kg|°C)(?!\p{L})/u,
  legend: [/^Isınan suyun yolu; nokta şu anki durum$/, /^Doyma kubbesi; sıvı kolu sol kenara yapışık$/, /^Buhar$/, /^Sıvı su$/],
  tableEnd: 'Doymuş buhar v_g',
};
