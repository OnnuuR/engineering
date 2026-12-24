import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const RANKINE: ConceptFixture = {
  key: 'rankine',
  url: '/makine/termodinamik/guc-cevrimleri/rankine-cevrimi/',
  topicUrl: '/makine/termodinamik/guc-cevrimleri/',
  id: 'me.thermodynamics.power-cycles.rankine-cycle',
  sim: 'rankine',
  title: 'Rankine Çevrimi',
  viewChunk: /\/_astro\/RankineView\.[^/]+\.js$/,
  gate: { correct: 'Yüzde birinden azı', wrong: 'Yaklaşık yarısı', correctId: 'binde-uc' },
  sliders: [/Kondenser basıncı/, /Türbin girişindeki sıcaklık/, /Kazan basıncı/],
  demo: { value: '10', valueText: /^10\skPa$/ },
  liveProbe: 'tk',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Neredeyse aynı kalır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Net iş kalmaz: kompresör hepsini alır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Verim artar, çıkışta damla çoğalır', exact: true }).click();
    },
    wrong: ['Yaklaşık yarıya iner', 'Verim %100 olur: artık ısı atılmaz', 'Verim artar, çıkan buhar da kurur'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'yuzde-kirk', card: 'santral' },
  taskAsk: false,
  presets: { calm: 'Kızgın buhar', alert: null },
  advanced: false,
  states: [
    {
      // En ıslak çıkış, en kısa çevrim.
      name: 'en yüksek basınçta, en az kızdırmayla',
      async reach(page) {
        await slider(page, RANKINE, 2).fill('14');
        await slider(page, RANKINE, 1).fill('350');
        await slider(page, RANKINE).fill('5');
        await expect(page.locator('.readout tbody td').nth(2)).toHaveText(/^0,64/);
      },
    },
    {
      // En yüksek verim, en kalın iş oku.
      name: 'üç kol sonuna kadar açıkken',
      async reach(page) {
        await slider(page, RANKINE, 2).fill('14');
        await slider(page, RANKINE, 1).fill('550');
        await slider(page, RANKINE).fill('5');
        await expect(page.locator('.readout tbody td').first()).toHaveText('%43,7');
      },
    },
  ],
  lede: { forbidden: ['yarı', 'onda', 'yüzde', 'pompa', 'kıl', 'az '], asks: 'neden vazgeçilmezdir?' },
  unmodeled: [{ at: 'predict.prompt', token: '30 katı', why: "3 MPa'nın atmosfer basıncına (101,325 kPa) oranı; sayfanın derleme testi hesaplar" }],
  units: /\d\u202f(?:kJ\/kg|MPa|kPa|°C)(?!\p{L})/u,
  legend: [/^Alınan ısı q_g; ortalama sıcaklığı T_m$/, /^İş: türbinin verdiği w_t, pompanın aldığı w_p$/, /^Atılan ısı q_ç$/, /^Doyma kubbesi: solu sıvı, sağı kızgın buhar, altı karışım$/],
  tableEnd: 'Kondenserin sıcaklığı T_k',
};
