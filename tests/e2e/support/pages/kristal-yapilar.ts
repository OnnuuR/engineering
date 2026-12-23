import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Yapı seçimi: gizli radyo düğmesi, görünen parça etiketidir. */
export const chooseStructure = (page: Page, name: 'HMK' | 'YMK' | 'SPH') =>
  page.locator('.controls').getByRole('radio', { name, exact: true }).check({ force: true });
export const cellToggle = (page: Page) => page.locator('.controls').getByRole('checkbox', { name: 'Birim hücreyi göster' });

export const KRISTAL: ConceptFixture = {
  key: 'kristal',
  url: '/makine/malzeme-bilimi/kristal-yapi/kristal-yapilar/',
  topicUrl: '/makine/malzeme-bilimi/kristal-yapi/',
  id: 'me.materials.crystal-structure.bcc-fcc-hcp',
  sim: 'crystal',
  title: 'Kristal Yapılar: HMK, YMK ve SPH',
  // Işık masasında bilye yığını.
  viewChunk: /\/_astro\/CrystalView\.[^/]+\.js$/,
  gate: { correct: 'İkisinde eşit miktarda', wrong: 'Işık noktaları geçen yığında', correctId: 'esit' },
  sliders: [/Kat sayısı/],
  // Gösteri SPH yığınını iki kattan altı kata çıkarır.
  demo: { value: '6', valueText: /^6 kat$/ },
  liveProbe: 'layers',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Kısalır', exact: true }).click();
      await quiz.getByRole('button', { name: 'ABCABC dizili olan', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yaklaşık %40', exact: true }).click();
    },
    wrong: ['Uzar', 'İkisi de uzayamaz', 'Yaklaşık %5'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'isigi-kes', card: 'magnezyum-parca' },
  taskAsk: false,
  presets: { calm: 'Demir: HMK, 2 kat', alert: null },
  advanced: false,
  states: [
    {
      // Kararan masa: en uzun yığın yana yatar, yanında birim hücre durur.
      name: 'altı katlı YMK ve birim hücresiyle',
      async reach(page) {
        await chooseStructure(page, 'YMK');
        await slider(page, KRISTAL).fill('6');
        await cellToggle(page).check();
        await expect(page.locator('.readout tbody td').nth(1)).toHaveText('ABCABC');
      },
    },
    {
      // Işığın çoğu geçer: bilyeler birbirine değmeyen tek kat.
      name: 'tek katlı HMK',
      async reach(page) {
        await chooseStructure(page, 'HMK');
        await slider(page, KRISTAL).fill('1');
        await expect(page.locator('.readout tbody td').last()).toHaveText('yok');
      },
    },
  ],
  // Kapı boşluğun miktarını ve ışığı sorar; cümle bükülme farkının nedenini sorar.
  lede: { forbidden: ['eşit', 'boşluk', 'dolu', 'ışık', 'üçüncü', 'yön'], asks: 'huylarını ayıran nedir?' },
  units: /\d\u202f(?:°C|g|m|mm)(?!\p{L})/u,
  legend: [
    /^Işık noktası: alttan üste açık kalan yol$/,
    /^A katı$/,
    /^B katı$/,
    /^C katı \(yalnızca YMK\)$/,
    /^Düz çizgi: yandan görünen sıkı kat \(YMK'de dört yönün en çok ikisi\), kayma yolu$/,
    /^Zikzak: sıkı kat değil$/,
  ],
  tableEnd: 'Sıkı kat yönü',
};
