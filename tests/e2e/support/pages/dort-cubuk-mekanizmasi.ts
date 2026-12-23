import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const FOURBAR: ConceptFixture = {
  key: 'dört çubuk',
  url: '/makine/makine-teorisi/duzlemsel-mekanizmalar/dort-cubuk-mekanizmasi/',
  topicUrl: '/makine/makine-teorisi/duzlemsel-mekanizmalar/',
  id: 'me.theory-of-machines.planar-mechanisms.four-bar-grashof',
  sim: 'fourbar',
  title: 'Dört Çubuk Mekanizması ve Grashof Koşulu',
  // Dört çubuk ve terazi.
  viewChunk: /\/_astro\/FourbarView\.[^/]+\.js$/,
  gate: { correct: 'Tam dönemez, salınır', wrong: 'Yine tam döner', correctId: 'salinir' },
  // Gösterinin oynattığı çıkış çubuğu önce; sayfada giriş çubuğu birincidir.
  sliders: [/Çıkış çubuğu/, /Giriş çubuğu/, /Sabit çubuk/],
  demo: { value: '3', valueText: /^3,0\scm$/ },
  liveProbe: 'extremes',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'İkisi de salınır', exact: true }).click();
      await quiz.getByRole('button', { name: /^Sabit çubuğu 75\smm yapmak$/ }).click();
      await quiz.getByRole('button', { name: "80°'lik konumda", exact: true }).click();
    },
    wrong: ['Yine ikisi de tam döner', 'Daha güçlü bir motor takmak', 'İkisinde aynıdır'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'pedal', card: 'dikis' },
  taskAsk: false,
  presets: { calm: 'Üçlü sarkaç', alert: null },
  advanced: true,
  states: [
    {
      name: 'değişim noktasında',
      async reach(page) {
        await slider(page, FOURBAR, 0).fill('4');
        await expect(page.locator('.alerts .alert--warn')).toBeVisible();
        await expect(page.locator('.readout tbody td').first()).toHaveText('Değişim noktalı');
      },
    },
    {
      name: 'çift krankta',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: '3-6-5-7, sabit 3: çift krank', exact: true }).click();
        await expect(page.locator('.readout tbody td').first()).toHaveText('Çift krank');
      },
    },
  ],
  // Kapının seçenekleri (döner, dönemez, salınır) ve cevabın gerekçesi; cümle hangi çubuğun dönebildiğini sorar.
  lede: { forbidden: ['salın', 'döner', 'dönem', 'kısa', 'uzun', 'sarkaç', 'toplam', 'giriş'], asks: 'hangi çubuk tam tur atabilir?' },
  units: /\d\u202f(?:mm|cm)(?!\p{L})/u,
  legend: [/^Giriş çubuğu \(motor\)$/, /^Biyel$/, /^Çıkış çubuğu$/, /^Sabit çubuk$/, /^Ucun yolu: daire tam tur, çentikli yay salınım$/],
  tableEnd: 'Öbür ikisinin toplamı p + q',
};
