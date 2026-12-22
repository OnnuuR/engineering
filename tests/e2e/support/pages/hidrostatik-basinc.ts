import { expect } from '@playwright/test';
import { openAdvanced, quizItem, quizOf, slider, submit, type ConceptFixture } from '../fixture';

export const HIDROSTATIK: ConceptFixture = {
  key: 'hidrostatik',
  url: '/makine/akiskanlar-mekanigi/akiskan-statigi/hidrostatik-basinc/',
  topicUrl: '/makine/akiskanlar-mekanigi/akiskan-statigi/',
  id: 'me.fluid-mechanics.fluid-statics.hydrostatic-pressure',
  sim: 'hydrostatic',
  title: 'Hidrostatik Basınç',
  viewChunk: /\/_astro\/HydrostaticView\.[^/]+\.js$/,
  // Etiketlerde sayı ile birim dar bölünemez boşlukla bağlıdır; ad eşleştirmesi boşlukları tek tipe indirir.
  gate: {
    correct: 'Yaklaşık 118 kN: su, tabanı ağırlığının 4 katıyla iter',
    wrong: 'Yaklaşık 29 kN: su, tabanı ağırlığı kadar iter',
    correctId: 'ayni',
  },
  sliders: [/Üst bölüm kesiti/, /Sıvı yüksekliği/],
  // Gösteri üst bölümü 0,2 m²'lik boruya daraltır.
  demo: { value: '0.2', valueText: /^0,2\sm²$/ },
  // Gösteriden önce 117,72 kN, sonra 29,43 kN.
  liveProbe: 'weight',
  quiz: {
    total: 3,
    numeric: true,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^Haksız; basınç yaklaşık 59\skPa artar/ }).click();
      await submit(quizItem(page, 2).getByRole('textbox'), '3,9');
      await quiz.getByRole('button', { name: /^Göstergeler aynı, teraziler farklı/ }).click();
    },
    wrong: [/^Haklı; artış/, /^Göstergeler de teraziler de/],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'az-su-buyuk-kuvvet', card: 'ince-boru' },
  // Dik çeperde taban kuvveti ağırlığa eşittir, uyarı yoktur; geniş haznede "Basamak taşıyor".
  taskAsk: true,
  presets: { calm: 'Dik çeperli depo', alert: 'Geniş hazne' },
  advanced: true,
  states: [
    {
      // Üst bölüm en geniş hâlinde: tuvaldeki en geniş depo ve "Basamak taşıyor" uyarısı.
      name: 'basamak uyarısı açıkken',
      async reach(page) {
        await slider(page, HIDROSTATIK, 0).fill('4.5');
        await expect(page.locator('.alerts .alert')).toContainText('Basamak taşıyor.');
      },
    },
    {
      // En büyük sayılar: tablo hücreleri ve uyarı en uzun hâlindedir.
      name: 'sıvı en yüksek hâlindeyken',
      async reach(page) {
        await slider(page, HIDROSTATIK, 1).fill('12');
        await expect(page.locator('.readout').first().locator('tbody tr').last()).toContainText(/117,72\skPa/);
      },
    },
    {
      name: 'benzin seçiliyken',
      async reach(page) {
        await openAdvanced(page);
        await page.locator('label.segment', { hasText: 'Benzin' }).click();
        await expect(page.locator('.segment.selected')).toHaveText('Benzin');
      },
    },
  ],
  // Kapının cevabını ele veren özellikler: ağırlık, miktar, şekil, yükseklik, derinlik, kalınlık.
  lede: { forbidden: ['ağırlı', 'miktar', 'şekl', 'şekil', 'yüksek', 'derin', 'kalın'], asks: 'aynı kısa bağıntı' },
  units: /\d\u202f(?:m²|m³|m|kN|kPa|atm|bar|mm|ton)(?!\p{L})/u,
  legend: [/^mavi: basınç/, /^yeşil: derinlik h/, /^F: sıvının tabana/, /^W: sıvının ağırlığı/, /^taralı: tavanın ya da basamağın/],
  tableEnd: 'Taban',
  unmodeled: [
    {
      at: 'sim.presets[2].description',
      token: '2 katı',
      why: 'Üst bölümün kesitinin tabana oranı (A₂/A₁); simülasyon bunu büyüklük olarak yazmaz.',
    },
  ],
};
