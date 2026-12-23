import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const CIVATA: ConceptFixture = {
  key: 'civata',
  url: '/makine/makine-elemanlari/civatali-baglantilar/civata-on-yuku/',
  topicUrl: '/makine/makine-elemanlari/civatali-baglantilar/',
  id: 'me.machine-design.bolted-joints.bolt-preload',
  sim: 'boltpreload',
  title: 'Cıvata Ön Yükü',
  viewChunk: /\/_astro\/BoltpreloadView\.[^/]+\.js$/,
  gate: { correct: 'Küçük kısmı: 22 kN', wrong: 'Tamamı: 30 kN', correctId: 'azi' },
  sliders: [/Dış yük/, /Ön yük/, /Rijitlik oranı/],
  // Gösteri kapının dış yükünü bindirir: ön yük 20 kN, parçalar dört kat rijit, dış yük 0'dan 10 kN'a.
  demo: { value: '10', valueText: /^10\skN$/ },
  // Gövdedeki tek canlı değer parçaları ayıran dış yüktür; kapının sorduğu çekme ve yük payı canlı yazılmaz.
  liveProbe: 'separation',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^26\skN$/ }).click();
      await quiz.getByRole('button', { name: 'Gevşek olanın', exact: true }).click();
      await quiz.getByRole('button', { name: "B'ninkine", exact: true }).click();
    },
    wrong: [/^36\skN$/, 'Sıkı olanın', "A'nınkine"],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'pay', card: 'flans' },
  taskAsk: false,
  presets: { calm: 'İyi sıkılmış', alert: 'Az sıkılmış' },
  advanced: false,
  states: [
    {
      // En geniş boşluk ve en uzun oklar: sıkılmamış cıvata, en büyük dış yük.
      name: 'sıkılmamış cıvatada, en büyük dış yükte',
      async reach(page) {
        await slider(page, CIVATA, 1).fill('0');
        await slider(page, CIVATA).fill('40');
        await expect(page.locator('.alerts .alert--warn')).toContainText('Parçalar ayrıldı');
      },
    },
    {
      // En uzun çubuk (60 kN) ve öbür uyarı: çok sıkılmış cıvata, eşit rijitlikte parçalar.
      name: 'kalıcı uzama sınırının üstünde',
      async reach(page) {
        await slider(page, CIVATA, 1).fill('40');
        await slider(page, CIVATA, 2).fill('1');
        await slider(page, CIVATA).fill('40');
        await expect(page.locator('.alerts .alert--bad')).toContainText('kalıcı uzama sınırını');
      },
    },
  ],
  // Kapının sorduğu büyüklük ve cevabın yönleri; cümle cıvatalara ne olduğunu sorar.
  lede: { forbidden: ['eklen', 'çekme', 'pay', 'beşte', 'rijit', 'artar', 'değişmez', 'hissetmez'], asks: 'onlara ne olur?' },
  units: /\d\u202f(?:kN|mm)(?!\p{L})/u,
  legend: [
    /^Cıvatadaki çekme F_c$/,
    /^Parçalardaki basma F_p: yastığın rengi ve şişkinliği; kesikli kenar dış yükten önceki yastıktır$/,
    /^Dış yük P: ön yük çizgisinin solundaki parçası basmayı azaltır, sağındaki cıvataya eklenir$/,
    /^Kalıcı uzama sınırı: 48,9\skN \(M12, 8\.8 kalite\)$/,
    /^Işık: parçalar ayrıldı$/,
    /^Esneme ve boşluk abartılı çizilir$/,
  ],
  tableEnd: 'Parçaları ayıran dış yük',
  unmodeled: [
    { at: 'predict.options[2].label', token: '28 kN', why: 'yanlış seçenek: paylar ters alınınca 20 + 8 kN; sayfanın derleme testi hesaplar' },
    { at: 'predict.options[3].label', token: '30 kN', why: 'yanlış seçenek: ön yük ile dış yükün toplamı; sayfanın derleme testi hesaplar' },
  ],
};
