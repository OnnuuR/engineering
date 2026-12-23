import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Soldaki kuvveti kaldırıp geri getiren anahtar. */
export const pairToggle = (page: Page) => page.getByRole('checkbox', { name: 'Soldaki kuvvet de etkiyor', exact: true });

export const MOMENT: ConceptFixture = {
  key: 'moment',
  url: '/makine/statik/kuvvet-sistemleri/moment-ve-kuvvet-cifti/',
  topicUrl: '/makine/statik/kuvvet-sistemleri/',
  id: 'me.statics.force-systems.moment-and-couple',
  sim: 'couple',
  title: 'Moment ve Kuvvet Çifti',
  viewChunk: /\/_astro\/CoupleView\.[^/]+\.js$/,
  gate: { correct: 'Değişmez: kuvvetlerin arası aynı', wrong: 'Büyür: kuvvetler cıvatadan uzaklaşıyor', correctId: 'degismez' },
  // İlki gösterinin oynattığı cıvatanın yeri, ikincisi çiftin kolu.
  sliders: [/Cıvatanın yeri/, /Çiftin kolu/],
  // Gösteri cıvatayı ortadan 0,6 m sağa, iki kuvvetin dışına taşır.
  demo: { value: '0.6', valueText: /^ortanın 0,60\sm sağında$/ },
  // Kapının cevabı olan toplam moment canlı yazılmaz; gövdede yalnızca sağdaki kuvvetin kolu canlıdır.
  liveProbe: 'armRight',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Ortası yerinde kalır, çubuk döner', exact: true }).click();
      await quiz.getByRole('button', { name: 'İkisi eşit: yalnızca F ve d belirler', exact: true }).click();
      await quiz.getByRole('button', { name: /^0\sN·m$/ }).click();
    },
    // Her biri bağlı olduğu yanılgının cevabı: sıfır bileşke denge; uzaklaşan çift büyür; kol uygulama yerine uzaklık.
    wrong: ['Kıpırdamaz, kuvvetler birbirini götürür', 'Boştaki uçta: duvara uzaklık daha çok', /^40\sN·m$/],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'cizgi', card: 'direksiyon' },
  taskAsk: false,
  presets: { calm: 'Cıvata ortada', alert: null },
  advanced: false,
  states: [
    {
      // Eksi moment, taralı şerit ve cıvatanın karşı kuvveti birlikte.
      name: 'tek kuvvet, cıvata çizginin öbür yanında',
      async reach(page) {
        await pairToggle(page).uncheck();
        await slider(page, MOMENT, 0).fill('0.6');
        await expect(page.locator('.readout tbody tr').last().locator('td').last()).toHaveText(/^−20\sN·m$/);
        await expect(page.locator('.readout tbody tr').nth(1).locator('td').last()).toHaveText('—');
      },
    },
  ],
  lede: { forbidden: ['moment', 'kuvvet', 'çift', 'aynı', 'değiş', 'yük'], asks: 'mil için arada ne fark var?' },
  units: /\d\u202f(?:N·m|N|m)(?!\p{L})/u,
  legend: [
    /^Şerit: eni moment kolu, boyu kuvvet, alanı moment$/,
    /^Kuvvet F ve kesikli etki çizgisi$/,
    /^\+ saat yönünün tersine döndürür$/,
    /^− saat yönünde döndürür, düşülür$/,
    /^Cıvatanın levhaya uyguladığı karşılık$/,
  ],
  tableEnd: 'Toplam',
};
