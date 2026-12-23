import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const heatInput = (page: Page) => page.getByRole('slider', { name: /Isı girdisi/ });
export const preheat = (page: Page) => page.getByRole('slider', { name: /Ön ısıtma sıcaklığı/ });
/** Tablonun ilk satırı: soğuma süresi */
export const coolingCell = (page: Page) => page.locator('.readout tbody tr').first().locator('td');

export const ITAB: ConceptFixture = {
  key: 'itab',
  url: '/makine/imal-usulleri/kaynak/isidan-etkilenen-bolge/',
  topicUrl: '/makine/imal-usulleri/kaynak/',
  id: 'me.manufacturing.welding.heat-affected-zone',
  sim: 'weld',
  title: 'Isıdan Etkilenen Bölge (ITAB)',
  viewChunk: /\/_astro\/WeldView\.[^/]+\.js$/,
  gate: { correct: "30\u202fmm'likte", wrong: "10\u202fmm'likte", correctId: 'kalin' },
  sliders: [/Levhanın kalınlığı/, /Isı girdisi/, /Ön ısıtma sıcaklığı/],
  demo: { value: '30', valueText: /^30\smm$/ },
  liveProbe: 'heat',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Katı kaldı, yapısı değişti', exact: true }).click();
      await quiz.getByRole('button', { name: 'Dar, sert bir şerit', exact: true }).click();
      await quiz.getByRole('button', { name: 'Köşedekinin', exact: true }).click();
    },
    wrong: ['Eridi ve yeniden katılaştı', 'Dar, yumuşak bir şerit', 'Düz levhadakinin'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'yavaslat', card: 'on-isitma' },
  taskAsk: false,
  presets: { calm: 'İnce levha', alert: null },
  advanced: false,
  states: [
    {
      // En uzun kuyruk: turuncu parça tuvalin sol kenarına yakındır, işaret şeridin yumuşak ucundadır.
      name: 'en yavaş soğumada',
      async reach(page) {
        await slider(page, ITAB).fill('10');
        await heatInput(page).fill('1.2');
        await preheat(page).fill('150');
        await expect(coolingCell(page)).toHaveText(/^36,0\ss$/);
      },
    },
    {
      // En kısa kuyruk ve en kalın levha: işaret sert uçtadır.
      name: 'en çabuk soğumada',
      async reach(page) {
        await slider(page, ITAB).fill('30');
        await heatInput(page).fill('0.6');
        await preheat(page).fill('20');
        await expect(coolingCell(page)).toHaveText(/^1,9\ss$/);
      },
    },
  ],
  lede: { forbidden: ['sert', 'gevrek', 'soğu', 'martenzit', 'kalın', 'süre', 'levha'], asks: 'orada ne değişti?' },
  units: /\d\u202f(?:kJ\/mm|mm|s|°C)(?!\p{L})/u,
  legend: [
    /^1500\s°C'nin üstü: erimiş metal$/,
    /^800\s°C'nin üstü$/,
    /^800 ile 500\s°C arası: boyu, soğuma süresi × kaynak hızı$/,
    /^Dikiş: eriyip katılaşan metal$/,
    /^ITAB: erimeden yapısı değişen şerit\. Rengi soğuma süresinden gelir, sertlik değeri değildir$/,
  ],
  tableEnd: 'Dikişin genişliği',
  unmodeled: [0, 1, 2].flatMap((option) =>
    ['800 °C', '500 °C'].map((token) => ({
      at: `predict.options[${option}].feedback`,
      token,
      why: 'soğuma süresinin ölçüldüğü sıcaklık: modelin sabitidir, büyüklük olarak yazılmaz; değerini fizik testi sınar',
    })),
  ),
};
