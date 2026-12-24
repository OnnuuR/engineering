import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Yük düğmesi: yayılı yükte tekil yükün yeri etkisizdir ve kaydırıcısı görünmez. */
export const pickLoad = (page: Page, name: 'Yayılı' | 'Tekil' | 'İkisi'): Promise<void> =>
  page.locator('.controls').getByRole('radio', { name, exact: true }).check({ force: true });
export const pointPlace = (page: Page) => page.getByRole('slider', { name: /Tekil yükün yeri/ });

export const KIRIS: ConceptFixture = {
  key: 'kiris',
  url: '/makine/statik/ic-kuvvetler/kesme-ve-moment-diyagramlari/',
  topicUrl: '/makine/statik/ic-kuvvetler/',
  id: 'me.statics.internal-forces.shear-and-moment-diagrams',
  sim: 'beam',
  title: 'Kesme Kuvveti ve Eğilme Momenti Diyagramları',
  viewChunk: /\/_astro\/BeamView\.[^/]+\.js$/,
  gate: { correct: 'En büyük değerindedir', wrong: 'O da sıfırdır', correctId: 'tepe' },
  // Açılışta yük yayılıdır: tekil yükün kaydırıcısı (`a`) gizlidir.
  sliders: [/Kesimin yeri/],
  demo: { value: '6', valueText: /^6,0\sm$/ },
  liveProbe: 'x',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^Soldan 3\sm'de$/ }).click();
      await quiz.getByRole('button', { name: 'Sıfıra yakındır: henüz az alan birikti', exact: true }).click();
      await quiz.getByRole('button', { name: /^20\skN·m$/ }).click();
    },
    wrong: [/^Soldan 2\sm'de$/, "En büyük değerine yakındır: V'yi izler", /^12\skN·m$/],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'yirmi', card: 'betonarme' },
  taskAsk: false,
  presets: { calm: 'Tekil yük ortada', alert: null },
  advanced: false,
  states: [
    {
      // Kesim tekil yükün altında: V iki değerli, tablonun ve tuvalin en uzun yazısı; ikinci kaydırıcı görünür.
      name: 'iki yük birlikte, kesim yükün altındayken',
      async reach(page) {
        await pickLoad(page, 'İkisi');
        await pointPlace(page).fill('5');
        await slider(page, KIRIS).fill('5');
        await expect(page.locator('.readout tbody td').first()).toHaveText(/^−2,0 → −14,0\skN$/);
      },
    },
    {
      // En yüksek M ve en uzun oklar.
      name: 'en büyük momentte',
      async reach(page) {
        await pickLoad(page, 'İkisi');
        await pointPlace(page).fill('3');
        await slider(page, KIRIS).fill('3');
        await expect(page.locator('.readout tbody td').nth(2)).toHaveText(/^27,0\skN·m$/);
      },
    },
  ],
  lede: { forbidden: ['sıfır', 'tepe', 'orta', 'en büyük', 'mesnet', 'moment'], asks: 'raf en çok neresinden zorlanır, kesmeden nasıl bilirsin?' },
  units: /\d\u202f(?:kN·m|kN|m)(?!\p{L})/u,
  legend: [
    /^Boyanan alan, V'nin artı bölümü$/,
    /^Boyanan alan, V'nin eksi bölümü$/,
    /^Kesim; sağında kalan parça soluk$/,
    /^Yük; mavi oklar mesnet tepkileri$/,
  ],
  tableEnd: 'Sağ tepki R_B',
};
