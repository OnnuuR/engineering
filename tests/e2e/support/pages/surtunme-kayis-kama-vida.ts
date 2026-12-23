import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Üç kaydırıcıyı (tur, μ, çap) doldurur ve tablonun son satırındaki en büyük yükü bekler. */
export async function wrap(page: Page, [turns, mu, d]: readonly [string, string, string], load: string | RegExp): Promise<void> {
  for (const [index, value] of [turns, mu, d].entries()) await slider(page, SURTUNME, index).fill(value);
  await expect(page.locator('.readout tbody tr').last().locator('td')).toHaveText(load);
}

export const SURTUNME: ConceptFixture = {
  key: 'surtunme',
  url: '/makine/statik/surtunme/surtunme-kayis-kama-vida/',
  topicUrl: '/makine/statik/surtunme/',
  id: 'me.statics.friction.belt-wedge-screw',
  sim: 'capstan',
  title: 'Sürtünme: Kayış, Kama, Vida',
  viewChunk: /\/_astro\/CapstanView\.[^/]+\.js$/,
  gate: { correct: 'Yaklaşık 4300\u202fN', wrong: 'Yaklaşık 1300\u202fN', correctId: 'carp' },
  // İlki gösterinin oynattığı tur sayısı.
  sliders: [/Tur sayısı/, /Sürtünme katsayısı/, /Babanın çapı/],
  demo: { value: '2', valueText: /^2\stur$/ },
  // Kapının cevabı olan yük canlı yazılmaz; gövdede yalnızca sarım açısı ve değen boy canlıdır.
  liveProbe: 'beta',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: '900\u202fN', exact: true }).click();
      await quiz.getByRole('button', { name: 'İkisinde de aynı', exact: true }).click();
      await quiz.getByRole('button', { name: '200\u202fN', exact: true }).click();
    },
    // Her biri bağlı olduğu yanılgının cevabı: turlar eşit pay ekler; kalın daha iyi tutar; oran hep e^(μβ).
    wrong: [/^1800\sN$/, 'Büyük kasnakta', /^559\sN$/],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'kisa', card: 'kalin' },
  taskAsk: false,
  // Model bütün aralıkta geçerlidir: hiçbir ayar uyarı vermez.
  presets: { calm: 'Bir tur', alert: null },
  advanced: false,
  states: [
    { name: 'en büyük yük: üç tur, en yüksek sürtünme, kalın baba', reach: (page) => wrap(page, ['3', '0.4', '60'], /^188\.150\sN$/) },
    { name: 'yarım tur, kaygan halat, ince baba: el yük tarafında', reach: (page) => wrap(page, ['0.5', '0.1', '20'], /^137\sN$/) },
  ],
  lede: { forbidden: ['sürtün', 'sarım', 'kat', 'çarp', 'tur ', 'açı', 'halatın'], asks: 'geri kalanını tutan ne?' },
  units: /\d\u202f(?:N·m|kN|N|kg|rad|cm|mm|m)(?!\p{L})/u,
  legend: [
    /^Halat: çekme büyüdükçe kalınlaşır \(kalınlık logaritmik\)$/,
    /^Sarımın yanındaki sayı: o turun çekmeyi kaç katına çıkardığı$/,
    /^Yük: halat kaymadan tutulan en büyük ağırlık$/,
  ],
  tableEnd: 'En büyük yük T₂',
  unmodeled: [
    { at: 'predict.options[0].label', token: '760 N', why: 'Çeldirici: 659 N + 100 N; model bu yükü vermez.' },
    { at: 'predict.options[1].label', token: '1300 N', why: 'Çeldirici: 2 × 659 N; model bu yükü vermez.' },
    { at: 'predict.options[2].label', token: '4300 N', why: 'İki turun yükü 4338 N, yüzlüğe yuvarlanmış; sayfanın derleme testi hesaplar.' },
  ],
};
