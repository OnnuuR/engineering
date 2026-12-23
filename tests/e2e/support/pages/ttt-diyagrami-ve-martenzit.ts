import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Süre seçimi: gizli radyo düğmesi, görünen parça etiketidir. */
export const chooseHold = (page: Page, hold: string) => page.locator('.controls').getByRole('radio', { name: `${hold}\u202fs`, exact: true }).check({ force: true });
export const waterToggle = (page: Page) => page.locator('.controls').getByRole('checkbox', { name: /suya at$/ });

export const TTT: ConceptFixture = {
  key: 'ttt',
  url: '/makine/malzeme-bilimi/faz-donusumleri/ttt-diyagrami-ve-martenzit/',
  topicUrl: '/makine/malzeme-bilimi/faz-donusumleri/',
  id: 'me.materials.phase-transformations.ttt-martensite',
  sim: 'ttt',
  title: 'TTT Diyagramı ve Martenzit',
  viewChunk: /\/_astro\/TttView\.[^/]+\.js$/,
  gate: { correct: "600\u202f°C'de", wrong: "700\u202f°C'de", correctId: 'altiyuz' },
  sliders: [/Banyo sıcaklığı/],
  demo: { value: '600', valueText: /^600\s°C$/ },
  liveProbe: 'temp',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Olduğu gibi kalır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Daha erken', exact: true }).click();
      await quiz.getByRole('button', { name: "−80\u202f°C'lik banyoya indirilirse", exact: true }).click();
    },
    wrong: [/^Martenzite döner/, 'Daha geç', 'Suda bir gün bekletilirse'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'yarida-kes', card: 'kilic' },
  taskAsk: false,
  presets: { calm: 'Doğrudan suya at', alert: null },
  advanced: false,
  states: [
    {
      // Üç yapı birden: yol yüzün içinden suya iner, tanelerin dışı perlit, içi martenzittir.
      name: 'yarıda kesilen perlit dönüşümünde',
      async reach(page) {
        await slider(page, TTT).fill('630');
        await chooseHold(page, '10');
        await waterToggle(page).check();
        await expect(page.locator('.readout tbody td').nth(3)).toHaveText('%49,5');
      },
    },
    {
      // M_s'nin altındaki banyo: başlama süresi yoktur, yol iki köşe döner.
      name: 'M_s altındaki banyoda, en uzun beklemede',
      async reach(page) {
        await slider(page, TTT).fill('150');
        await chooseHold(page, '1000');
        await waterToggle(page).uncheck();
        await expect(page.locator('.readout tbody td').first()).toHaveText('hemen, martenzit');
      },
    },
  ],
  lede: { forbidden: ['burun', 'burnu', 'martenzit', 'perlit', 'çabuk', 'yavaş', '600', '700', 'eşit'], asks: 'fark nereden geliyor?' },
  unmodeled: [
    ...['predict.prompt', 'predict.options[0].feedback', 'predict.options[1].feedback'].map((at) => ({
      at, token: '727 °C', why: 'ötektoid sıcaklık: demir-karbon modelinin sabitidir, büyüklük olarak yazılmaz; değerini fizik testi sınar',
    })),
  ],
  units: /\d\u202f(?:°C|s)(?!\p{L})/u,
  legend: [
    /^Östenit$/,
    /^Perlit; beynitte çizgiler kesiktir$/,
    /^Martenzit$/,
    /^Başlama eğrisi \(yüzün profili\): %1 dönüştü; kesikli eğri: %99 dönüştü$/,
    /^Bant: parçanın yolu, ucundaki nokta şimdiki yeri; renklerin eni payları gösterir$/,
    /^Kesikli ok: ani iniş, süre işlemez$/,
  ],
  tableEnd: 'Parçanın son sıcaklığı T_son',
};
