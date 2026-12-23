import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Hareket yasasını seçer (radyo düğmesi). */
export const chooseLaw = (page: Page, law: 'Sabit hız' | 'Harmonik' | 'Sikloid'): Promise<void> =>
  page.locator('.controls').getByRole('radio', { name: law, exact: true }).check({ force: true });

/** Tablonun "İvme a" satırı: açıdaki değer ve tepe */
const accel = (page: Page) => page.locator('.readout tr', { has: page.locator('.symbol', { hasText: /^a$/ }) }).locator('td');

export const KAM: ConceptFixture = {
  key: 'kam',
  url: '/makine/makine-teorisi/kam-mekanizmalari/kam-profilleri/',
  topicUrl: '/makine/makine-teorisi/kam-mekanizmalari/',
  id: 'me.theory-of-machines.cams.cam-profiles',
  sim: 'cam',
  title: 'Kam Profilleri',
  // Dönen kam, izleyicisi ve bir turun üç şeridi.
  viewChunk: /\/_astro\/CamView\.[^/]+\.js$/,
  gate: { correct: 'Darbeli: hız iki uçta aniden değişir', wrong: 'Yumuşak: sabit hızda ivme yoktur', correctId: 'darbeli' },
  sliders: [/Kam açısı/, /Kamın açısal hızı/],
  // Gösteri iki köşeyi izleyicinin altından geçirir.
  demo: { value: '150', valueText: /^150°$/ },
  liveProbe: 's',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: "60°'de sınırsızdır", exact: true }).click();
      await quiz.getByRole('button', { name: 'Evet, eğimi ani değişirse', exact: true }).click();
      await quiz.getByRole('button', { name: 'B, ivmesi kesintisiz', exact: true }).click();
    },
    wrong: ['Her açıda sıfırdır', 'Hayır, yolları çok yakın', 'A, tepe ivmesi küçük'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'hizli', card: 'supap' },
  taskAsk: false,
  // Model her durumda yasanın istediği hareketi verir: uyarı yoktur.
  presets: { calm: 'Harmonik, açı 30°', alert: null },
  advanced: false,
  states: [
    {
      // Köşe ucun altında: çekiç, ışınlar ve değeri olmayan ivme.
      name: 'köşe izleyicinin altındayken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Sabit hız, açı 30°', exact: true }).click();
        await expect(accel(page)).toHaveText(['yukarı iğne', 'sınırsız']);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // En yüksek eğriler, en uzun sayılar.
      name: 'en hızlı sikloid kamda, inişte',
      async reach(page) {
        await chooseLaw(page, 'Sikloid');
        await slider(page, KAM, 1).fill('400');
        await slider(page, KAM, 0).fill('203');
        await expect(accel(page)).toHaveText([/^−89,3\sm\/s²$/, /^89,4\sm\/s²$/]);
      },
    },
  ],
  // Kapının seçenekleri ve cevabın gerekçesi (uçlarda sıçrayan hız, darbe); cümle hareketin biçime nasıl yazıldığını sorar.
  lede: { forbidden: ['ivme', 'darbe', 'vur', 'aniden', 'hız', 'köşe', 'çekiç'], asks: 'nasıl yazılır?' },
  units: /\d\u202f(?:d\/dk|mm|m\/s²)(?!\p{L})/u,
  legend: [
    /^Yol: şeritte açık, temel dairenin çevresinde sarılı$/,
    /^Hız$/,
    /^İvme$/,
    /^Köşe ve iğne; çekiç: kam vurur, havadaki uç: izleyici kopar$/,
    /^Basamak: ivme bir anda sıçrar$/,
  ],
  tableEnd: 'İvmede sıçrama',
};
