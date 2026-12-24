import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Yükü, devir sayısını ve geçen süreyi yazar. */
export async function setBearing(page: Page, load: number, speed: number, elapsed: number): Promise<void> {
  for (const [i, value] of [load, speed, elapsed].entries()) await slider(page, BEARING, i).fill(String(value));
}
const lastCell = (page: Page) => page.locator('.readout tbody tr').last().locator('td');

export const BEARING: ConceptFixture = {
  key: 'rulman',
  url: '/makine/makine-elemanlari/rulmanlar/rulman-omru-l10/',
  topicUrl: '/makine/makine-elemanlari/rulmanlar/',
  id: 'me.machine-design.rolling-bearings.l10-life',
  sim: 'bearinglife',
  title: 'Rulman Ömrü: L₁₀',
  // 100 rulmanlık pano ve altında zaman cetveli.
  viewChunk: /\/_astro\/BearinglifeView\.[^/]+\.js$/,
  gate: { correct: 'Sekizde birine iner', wrong: 'Yarısına iner', correctId: 'sekizde' },
  sliders: [/Yük/, /Devir sayısı/, /Geçen süre/],
  // Gösteri yükü iki katına çıkarır; saat yerinde durur.
  demo: { value: '5', valueText: /^5,0\skN$/ },
  liveProbe: 'load',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: "20'sinin", exact: true }).click();
      await quiz.getByRole('button', { name: /^27\skatı$/ }).click();
      await quiz.getByRole('button', { name: '1000 milyon devir', exact: true }).click();
    },
    wrong: ["100'ünün", /^3\skatı$/, 'Sınırsız'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'yavaslat', card: 'tekerlek' },
  taskAsk: false,
  presets: { calm: 'L10 anı, hafif yük', alert: null },
  advanced: false,
  states: [
    {
      // Aralığın bir ucu: bayrağın yerinde sağı gösteren ok, en uzun sayılar.
      name: 'L₁₀ cetvele sığmayınca',
      async reach(page) {
        await setBearing(page, 2, 600, 30_000);
        await expect(lastCell(page)).toHaveText('2');
      },
    },
    {
      name: 'bütün rulmanlar yorulunca',
      async reach(page) {
        await setBearing(page, 10, 3000, 30_000);
        await expect(lastCell(page)).toHaveText('100');
      },
    },
  ],
  // Kapının seçenekleri ve gerekçeleri; cümle yalnızca tek bir sayının ne söylediğini sorar.
  lede: { forbidden: ['yük', 'küp', 'yarı', 'kısal', 'oran', 'onda', 'devir'], asks: 'o sayı neyi söyler?' },
  units: /\d\u202fsaat(?!\p{L})/u,
  legend: [/^Çalışan rulman \(dönüşü ağır çekim\)$/, /^Yorulmuş rulman$/, /^L₁₀ bayrağı$/, /^Geçen süre; ucunda imleç$/],
  tableEnd: 'Yorulmuş rulman (beklenen)',
};
