import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Tablodaki satırın hücresi: 0 akma dayanımı, 1 ip, 2 ağaç aralığı, 3 kusursuz kristale oran */
const cell = (page: Page, row: number) => page.locator('.readout tbody td').nth(row);

export const DISLOKASYON: ConceptFixture = {
  key: 'dislokasyon',
  url: '/makine/malzeme-bilimi/dislokasyonlar/dislokasyon-ve-peklesme/',
  topicUrl: '/makine/malzeme-bilimi/dislokasyonlar/',
  id: 'me.materials.dislocations.strain-hardening',
  sim: 'dislocation',
  title: 'Dislokasyon ve Pekleşme',
  // Kayma düzlemi tepeden, altında iki çubuk.
  viewChunk: /\/_astro\/DislocationView\.[^/]+\.js$/,
  gate: { correct: 'Yumuşar, elle bükülür', wrong: 'Daha da sertleşir, bükülmez', correctId: 'yumusak' },
  sliders: [/Dislokasyon yoğunluğu/, /Uygulanan gerilme/],
  // Gösteri ormanı 1000 kat seyreltir.
  demo: { value: '1', valueText: /^1\skm\/mm³$/ },
  liveProbe: 'spacing',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Az, çok, hiç', exact: true }).click();
      await quiz.getByRole('button', { name: 'İki yarının sınırında', exact: true }).click();
      await quiz.getByRole('button', { name: 'Soğukken dövmek', exact: true }).click();
    },
    wrong: ['Çok, az, hiç', 'Kaymış yarı boyunca', 'Kızdırıp suya atmak'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'az-agac', card: 'kangal' },
  taskAsk: false,
  // Model bütün aralıkta geçerlidir: hiçbir durumda uyarı yoktur.
  presets: { calm: 'Az dövülmüş bakır, ip durur', alert: null },
  advanced: false,
  states: [
    {
      // En sık orman, en büyük gerilme: ip yine de geçer.
      name: 'en sık ormanı geçen ip',
      async reach(page) {
        await slider(page, DISLOKASYON, 0).fill('1000');
        await slider(page, DISLOKASYON, 1).fill('400');
        await expect(slider(page, DISLOKASYON, 0)).toHaveAttribute('aria-valuetext', /^1000\skm\/mm³$/);
        await expect(cell(page, 0)).toHaveText(/^366,9\sMPa$/);
        await expect(cell(page, 1)).toHaveText('geçer');
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // Yüksüz bakır: çubuk boş, ip düz.
      name: 'yüksüz bakırda',
      async reach(page) {
        await slider(page, DISLOKASYON, 1).fill('0');
        await expect(slider(page, DISLOKASYON, 1)).toHaveAttribute('aria-valuetext', /^0\sMPa$/);
        await expect(cell(page, 1)).toHaveText('durur');
      },
    },
  ],
  // Kapı ısıtılan çubuğun sertliğini sorar; cümle bükülen telin neden düzelmediğini sorar.
  lede: { forbidden: ['yumuşa', 'sertleş', 'ısı', 'tavla', 'dislokasyon', 'dayanım'], asks: 'o bir parmaklık yere ne oldu?' },
  units: /\d\u202f(?:GPa|MPa|km|km\/mm³|mm³|nm|µm)(?!\p{L})/u,
  legend: [
    /^İp: yürüyen dislokasyon; çizimin altından üstüne ilerler$/,
    /^Boyalı yer: kaymış bölge; üstteki kat burada bir atom adımı ileride$/,
    /^Ağaç: düzlemi delip geçen öbür dislokasyonlar$/,
    /^İnce çizgi ve ok: geçen ipin izi$/,
    /^Uygulanan gerilme$/,
    /^Akma dayanımı: gerilme onu aşınca ip geçer$/,
  ],
  tableEnd: 'Kusursuz kristalin dayanımına oranı',
};
