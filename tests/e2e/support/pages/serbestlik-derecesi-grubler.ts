import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const GRUBLER: ConceptFixture = {
  key: 'grübler',
  url: '/makine/makine-teorisi/duzlemsel-mekanizmalar/serbestlik-derecesi-grubler/',
  topicUrl: '/makine/makine-teorisi/duzlemsel-mekanizmalar/',
  id: 'me.theory-of-machines.planar-mechanisms.mobility-grubler',
  sim: 'mobility',
  title: 'Serbestlik Derecesi: Grübler',
  // Mekanizma, kalemin izi ve boncuklu sayım.
  viewChunk: /\/_astro\/MobilityView\.[^/]+\.js$/,
  gate: { correct: 'Yalnızca iki kolu bağlayan', wrong: 'İkisi de', correctId: 'baglayan' },
  sliders: [/Halkadaki çubuk/],
  demo: { value: '5', valueText: /^gövde dahil 5 çubuk$/ },
  liveProbe: 'joints',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^F\s=\s0, düzenek yapıdır$/ }).click();
      await quiz.getByRole('button', { name: '2 olur', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yere paralel yürür', exact: true }).click();
    },
    wrong: [/^F\s=\s2, iki motor gerekir$/, '0 olur', 'Hiç kıpırdamaz'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'nokta', card: 'kafes' },
  taskAsk: false,
  // Uyarı yalnızca eşit ve paralel kollara ara çubuk takılınca çıkar; hiçbir hazır ayar onu açmaz.
  presets: { calm: 'Altı uzuv, tek motor', alert: null },
  advanced: false,
  states: [
    {
      name: 'eşit ve paralel kollarda ara çubukla',
      async reach(page) {
        await page.getByRole('checkbox', { name: 'Kolları eşit ve paralel yap' }).check();
        await page.getByRole('checkbox', { name: 'Ara çubuk tak' }).check();
        await expect(page.locator('.alerts .alert--warn')).toBeVisible();
        await expect(page.locator('.readout tbody td').last()).toHaveText(/^çizgi, 18,8\scm$/);
      },
    },
    {
      name: 'eksi sayımda',
      async reach(page) {
        await slider(page, GRUBLER).fill('3');
        await expect(page.getByRole('checkbox', { name: 'Kolları eşit ve paralel yap' })).not.toBeChecked();
        await expect(page.locator('.readout tbody td').nth(4)).toHaveText('−1');
      },
    },
  ],
  // Kapının cevabı: hangi eklemenin kilitlediği. Cümle yalnızca eklemenin neyi değiştireceğini sorar.
  lede: { forbidden: ['kilit', 'gevşe', 'durdur', 'sağlam', 'halka', 'yalnız', 'hiçbir', 'iki motor'], asks: 'bir çubuk daha eklersen ne değişir?' },
  units: /\d\u202fcm²?(?!\p{L})/u,
  legend: [/^Giriş çubuğu$/, /^Biyel$/, /^Çıkış çubuğu$/, /^Eklenen çubuk$/, /^Gövde$/, /^Kalem ve izi$/, /^Boncuk: bir hareket$/, /^Mafsal: iki boncuğu siler$/, /^Motor$/],
  tableEnd: 'Kalemin izi',
};
