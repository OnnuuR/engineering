import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const LUMPED: ConceptFixture = {
  key: 'yigik',
  url: '/makine/isi-transferi/zamana-bagli-isi-iletimi/yigik-sistem-analizi-ve-biot-sayisi/',
  topicUrl: '/makine/isi-transferi/zamana-bagli-isi-iletimi/',
  id: 'me.heat-transfer.transient-conduction.lumped-capacitance',
  sim: 'lumped',
  title: 'Yığık Sistem Analizi ve Biot Sayısı',
  viewChunk: /\/_astro\/LumpedView\.[^/]+\.js$/,
  gate: { correct: 'İkisi, neredeyse aynı anda', wrong: 'Bakırınki, onlarca kat çabuk', correctId: 'ayni' },
  sliders: [/Geçen süre/, /Kürelerin çapı/],
  // Gösteri 0,70 zaman sabitine gelir: durgun havada 28 dk, iki bilyenin farkı yarıya inmiştir.
  demo: { value: '0.7', valueText: /^0,70 zaman sabiti$/ },
  // Gövdedeki canlı değerler patatesindir (Bi, merkez, yüzey); kapının sorduğu iki bilye canlı yazılmaz.
  liveProbe: 'poBi',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Yüzeye hava üfleyen bir fan', exact: true }).click();
      await quiz.getByRole('button', { name: 'Az kısalır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Çelik bilye', exact: true }).click();
    },
    wrong: ['Isıyı iki kat iyi ileten alaşım', 'Yarıya iner', 'İkisi birlikte'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'yigik-patates', card: 'kup' },
  taskAsk: false,
  presets: { calm: 'Durgun havada yarım τ', alert: null },
  advanced: false,
  states: [
    {
      // En çok halka: akan suda büyük küreler; patateste beş, çelikte üç.
      name: 'akan suda, en büyük kürelerde',
      async reach(page) {
        await page.getByRole('radio', { name: 'Akan su' }).check({ force: true });
        await slider(page, LUMPED).fill('1');
        await slider(page, LUMPED, 1).fill('10');
        await expect(page.locator('.stage canvas')).toHaveAttribute('aria-label', /bakırda 0, çelikte 3, patateste 5;/);
      },
    },
    {
      // Hiç halka yok: durgun havada küçük küreler, üçü de yığık sistem.
      name: 'durgun havada, en küçük kürelerde',
      async reach(page) {
        await page.getByRole('radio', { name: 'Durgun hava' }).check({ force: true });
        await slider(page, LUMPED, 1).fill('1');
        await expect(page.locator('.stage canvas')).toHaveAttribute('aria-label', /bakırda 0, çelikte 0, patateste 0;/);
      },
    },
  ],
  // Kapının sorduğu iki malzeme ve seçeneklerin yönleri; cümle hangi adımın beklettiğini sorar.
  lede: { forbidden: ['bakır', 'çelik', 'yarı', 'iletken', 'film', 'aynı an'], asks: 'hangi adım bekletir?' },
  units: /\d\u202f(?:cm|dk|°C)(?!\p{L})/u,
  legend: [/^Sıcaklık: 20\s°C'den 80\s°C'ye$/, /^Halka: merkezden dışarı her 10\s°C'lik düşüş$/],
  tableEnd: 'Merkezin ortamla farkı yarıya iner (dk)',
};
