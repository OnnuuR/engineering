import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const DEMIR_KARBON: ConceptFixture = {
  key: 'demir-karbon',
  url: '/makine/malzeme-bilimi/faz-diyagramlari/demir-karbon-diyagrami/',
  topicUrl: '/makine/malzeme-bilimi/faz-diyagramlari/',
  id: 'me.materials.phase-diagrams.iron-carbon-lever-rule',
  sim: 'ironcarbon',
  title: 'Demir-Karbon Diyagramı ve Kaldıraç Kuralı',
  viewChunk: /\/_astro\/IroncarbonView\.[^/]+\.js$/,
  gate: { correct: 'Yaklaşık yarısı', wrong: 'Yaklaşık yirmide biri', correctId: 'yarisi' },
  sliders: [/Sıcaklık/, /Karbon yüzdesi/],
  demo: { value: '700', valueText: /^700\s°C$/ },
  liveProbe: 't',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: '%75', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yaklaşık %12', exact: true }).click();
      await quiz.getByRole('button', { name: 'Ferritin ve sementitin karbonu', exact: true }).click();
    },
    wrong: ['%25', 'Yaklaşık %0,8', 'Ferritin ve perlitin karbonu'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'agir-ferrit', card: 'yapi-celigi' },
  taskAsk: false,
  presets: { calm: '%0,40 C, 728 °C', alert: null },
  advanced: false,
  states: [
    {
      // En çok sementit: en kalın ağ, bağ çizgisi diyagramın sağ kenarından çıkar.
      name: 'en çok karbonla, 727 °C\'nin hemen üstünde',
      async reach(page) {
        await slider(page, DEMIR_KARBON).fill('728');
        await slider(page, DEMIR_KARBON, 1).fill('2.14');
        await expect(page.locator('.readout tbody td').nth(4)).toHaveText('%23,2');
      },
    },
    {
      // Karbonsuz demir: tek faz, bağ çizgisi yok.
      name: 'saf demirde',
      async reach(page) {
        await slider(page, DEMIR_KARBON).fill('700');
        await slider(page, DEMIR_KARBON, 1).fill('0');
        await expect(page.locator('.readout tbody td').nth(1)).toHaveText('çizgi yok');
      },
    },
  ],
  lede: { forbidden: ['yarı', 'yirmi', 'perlit', 'yüzde elli', 'hepsi'], asks: 'nasıl okunur?' },
  unmodeled: [0, 2, 3].map((option) => ({
    at: `predict.options[${option}].feedback`,
    token: '727 °C',
    why: 'ötektoid sıcaklık: modelin sabitidir, büyüklük olarak yazılmaz; değerini fizik testi sınar',
  })),
  units: /\d\u202f°C(?!\p{L})/u,
  legend: [
    /^Ferrit \(α\)$/,
    /^Östenit \(γ\)$/,
    /^Sementit \(Fe₃C\)$/,
    /^Perlit: ferrit ile sementitin katmanları$/,
    /^İlk ferrit, ilk sementit: perlitten önce ayrılan; tahterevallideki pay perlitin içindekini de sayar$/,
    /^Kolun rengi: payını verdiği fazın rengi$/,
    /^Ok: sementitin ucu %6,70'te, çizimin dışında; alttaki tahterevalli bütün çizgidir$/,
  ],
  tableEnd: 'Perlitin payı',
};
