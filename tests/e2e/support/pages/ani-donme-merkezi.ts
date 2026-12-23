import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const ANI_DONME: ConceptFixture = {
  key: 'ani-donme',
  url: '/makine/dinamik/rijit-cisim-kinematigi/ani-donme-merkezi/',
  topicUrl: '/makine/dinamik/rijit-cisim-kinematigi/',
  id: 'me.dynamics.rigid-body-kinematics.instantaneous-center',
  sim: 'instantcenter',
  title: 'Ani Dönme Merkezi',
  // Telli tekerin tek kare fotoğrafı.
  viewChunk: /\/_astro\/InstantcenterView\.[^/]+\.js$/,
  gate: { correct: 'Üst yarıdakiler', wrong: 'Hepsi aynı ölçüde', correctId: 'ust' },
  sliders: [/Tekerin açısal hızı/, /Göbeğin sürati/, /P'nin çemberdeki yeri/],
  // Gösteri kilitli, kayan tekeri yuvarlanmaya getirir.
  demo: { value: '10', valueText: /^10\srad\/s, saat yönünde$/ },
  liveProbe: 'pSpeed',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^0,9\sm\/s$/ }).click();
      await quiz.getByRole('button', { name: 'Frizbinin dışında', exact: true }).click();
      await quiz.getByRole('button', { name: "Hayır: C'deki noktanın da ivmesi vardır", exact: true }).click();
    },
    wrong: [/^0,6\sm\/s$/, 'Frizbinin merkezinde', "Evet: C o an çubuğun duran merkezidir"],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'yaklastir', card: 'tren' },
  taskAsk: false,
  presets: { calm: 'Yuvarlanma', alert: null },
  advanced: false,
  states: [
    {
      // En uzun oklar: P'nin ucu tuvalin sağ kenarına ve tepesine en çok burada yaklaşır.
      name: 'en hızlı patinaj, P önde yukarıda',
      async reach(page) {
        await slider(page, ANI_DONME, 0).fill('16');
        await slider(page, ANI_DONME, 1).fill('6');
        await slider(page, ANI_DONME, 2).fill('45');
        await expect(page.locator('.readout tbody tr').last().locator('td').last()).toHaveText(/^2,0\sm\/s, geriye$/);
      },
    },
    {
      name: 'frende kayma: C çizimin altında, işaretler gizli',
      async reach(page) {
        await slider(page, ANI_DONME, 0).fill('4');
        await slider(page, ANI_DONME, 1).fill('5');
        await expect(page.locator('.stage canvas')).toHaveAttribute('aria-label', /C: göbeğin 1,25\sm altında/);
        await page.locator('.view').getByRole('button', { name: "C'yi ve okları gizle", exact: true }).click();
        await expect(page.locator('.stage canvas')).toHaveAttribute('aria-label', /C ve hız okları gizli/);
      },
    },
  ],
  // Kapının seçenekleri (üst, alt, hepsi) ve cevabın gerekçesi; cümle yalnızca noktanın var olup olmadığını ve yerini sorar.
  lede: { forbidden: ['üst', 'alt', 'tepe', 'yere', 'bulan', 'net ', 'hızlı', 'göbek'], asks: 'varsa nerededir?' },
  units: /\d\u202f(?:rad\/s|m\/s²?|mm|m|s)(?!\p{L})/u,
  legend: [
    /^Teller ve uçları: 1\/50 s'lik pozda taradıkları yer \(teker yarıçapı 0,50 m\)\. Kendi boyunca kayan tel hızlı gitse de net görünür; süratini ucunun izi gösterir$/,
    /^Yere göre hız$/,
    /^Kesikli: düşey çaptaki okların uçları$/,
    /^Hıza dik doğru$/,
    /^C: ani dönme merkezi$/,
  ],
  tableEnd: 'Alt: değme noktası',
};
