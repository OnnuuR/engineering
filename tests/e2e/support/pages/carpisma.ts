import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const IMPACT: ConceptFixture = {
  key: 'çarpışma',
  url: '/makine/dinamik/itki-ve-momentum/carpisma/',
  topicUrl: '/makine/dinamik/itki-ve-momentum/',
  id: 'me.dynamics.impulse-momentum.impact-restitution',
  sim: 'impact',
  title: 'Çarpışma ve Esneklik Katsayısı',
  // Flaşlı fotoğraf: çarpmadan önce ve sonra dörder kare.
  viewChunk: /\/_astro\/ImpactView\.[^/]+\.js$/,
  gate: { correct: '75\u202fm/s ile, sopadan hızlı', wrong: '50\u202fm/s ile, sopa kadar', correctId: 'hizli' },
  sliders: [/Esneklik katsayısı/, /Vuranın kütlesi/, /Vurulanın kütlesi/],
  // Gösteri, yapışık giden iki cismi ayırır.
  demo: { value: '0.8', valueText: /^0,80$/ },
  liveProbe: 'vCm',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^34\sm\/s$/ }).click();
      await quiz.getByRole('button', { name: 'Aynı kaldı: baştan beri sıfırdı', exact: true }).click();
      await quiz.getByRole('button', { name: 'Dörtte biri', exact: true }).click();
    },
    wrong: [/^10\sm\/s$/, 'Kayboldu: artık hareket eden yok', 'Yarısı'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'geri', card: 'sicrama' },
  taskAsk: false,
  presets: { calm: 'Golf vuruşu', alert: null },
  advanced: false,
  states: [
    {
      // En geniş açıklık ve en uzun momentum oku: fotoğrafın sağ kenarı.
      name: 'en ağır vuran en hafif topa çarpınca',
      async reach(page) {
        await slider(page, IMPACT, 0).fill('1');
        await slider(page, IMPACT, 1).fill('400');
        await slider(page, IMPACT, 2).fill('20');
        await expect(page.locator('.readout tbody tr').nth(1).locator('td')).toHaveText([/^0,0\sm\/s$/, /^95,2\sm\/s$/]);
      },
    },
    {
      name: 'vuran geri sekince',
      async reach(page) {
        await slider(page, IMPACT, 0).fill('1');
        await slider(page, IMPACT, 1).fill('50');
        await slider(page, IMPACT, 2).fill('400');
        await expect(page.locator('.readout tbody tr').first().locator('td')).toHaveText([/^50,0\sm\/s$/, /^−38,9\sm\/s$/]);
      },
    },
  ],
  // Cümle topun hızını neyin belirlediğini sorar; kütleyi, momentumu ve hızın büyüklüğünü söylemez.
  lede: { forbidden: ['momentum', 'kütle', 'esnek', 'enerji', 'ağır', 'hafif', 'm/s', 'sopadan'], asks: 'topun hızını ne belirler?' },
  units: /\d\u202f(?:m\/s|kg·m\/s|g|J|ms|mm)(?!\p{L})/u,
  legend: [
    /^Vuran \(A\)$/,
    /^Vurulan \(B\)$/,
    /^Ortak kütle merkezi ve toplam momentum$/,
    /^Aralarındaki açıklık$/,
    /^Her satır bir flaş, yukarıdan aşağıya 1\sms arayla: çizgi ne kadar yatıksa cisim o kadar hızlı$/,
  ],
  tableEnd: 'Kinetik enerji',
  unmodeled: [
    { at: 'predict.options[3].label', token: '250 m/s', why: 'yanlış seçenek: sopanın bütün momentumunu alan top' },
    { at: 'predict.options[3].feedback', token: '1250 J', why: 'o topun kinetik enerjisi; sayfanın derleme testi hesaplar' },
  ],
};
