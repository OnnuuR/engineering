import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const ISI_DEGISTIRICI: ConceptFixture = {
  key: 'isi-degistirici',
  url: '/makine/isi-transferi/isi-degistiriciler/isi-degistiriciler-lmtd-ve-ntu/',
  topicUrl: '/makine/isi-transferi/isi-degistiriciler/',
  id: 'me.heat-transfer.heat-exchangers.lmtd-ntu',
  sim: 'exchanger',
  title: 'Isı Değiştiriciler: LMTD ve ε-NTU',
  viewChunk: /\/_astro\/ExchangerView\.[^/]+\.js$/,
  gate: { correct: 'Evet, zıt yönde akarlarsa', wrong: 'Hayır, en fazla eşitlenirler', correctId: 'zit' },
  sliders: [/Isı geçiş alanı/, /Soğuk suyun debisi/],
  demo: { value: '1.2', valueText: /^1,2\sm²$/ },
  // Gövdedeki canlı değerler iki düzende geçen ısıdır; kapının cevabı (çıkış sıcaklıkları) canlı yazılmaz.
  liveProbe: 'heatCtr',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^90\s°C$/ }).click();
      await quiz.getByRole('button', { name: /^21,6\s°C$/ }).click();
      await quiz.getByRole('button', { name: 'Üçte bir artar', exact: true }).click();
    },
    wrong: [/^50\s°C$/, /^25,0\s°C$/, 'İki katına çıkar'],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'acik-fark', card: 'geri-kazanim' },
  taskAsk: false,
  presets: { calm: 'Küçük alan, az soğuk su', alert: null },
  advanced: false,
  states: [
    {
      // En küçük duvar: şeritler en dik, kanallar en kısa.
      name: 'en küçük alanda, az soğuk suyla',
      async reach(page) {
        await slider(page, ISI_DEGISTIRICI).fill('0.2');
        await slider(page, ISI_DEGISTIRICI, 1).fill('0.05');
        await expect(page.locator('.readout tbody td').first()).toHaveText(/^6,4\skW$/);
      },
    },
    {
      // Huninin ağzı: aynı yönlü akışta iki çıkış aynı yazılır, ters akışta soğuk çıkış girişe dayanır.
      name: 'en büyük alanda, az soğuk suyla',
      async reach(page) {
        await slider(page, ISI_DEGISTIRICI).fill('1.6');
        await slider(page, ISI_DEGISTIRICI, 1).fill('0.05');
        await expect(page.locator('.readout tbody tr').nth(2).locator('td')).toHaveText([/^60,0\s°C$/, /^79,3\s°C$/]);
      },
    },
  ],
  // Kapının cevabı yöndedir; cümle yalnızca geçen ısıyı neyin belirlediğini sorar.
  lede: { forbidden: ['zıt', 'ters', 'yön', 'uç', 'karşı', 'eşit'], asks: 'geçen ısıyı ne belirler?' },
  units: /\d\u202f(?:°C|m²|kW|kg\/s|W)(?!\p{L})/u,
  legend: [
    /^Sıcak su$/,
    /^Soğuk su$/,
    /^İki şeridin arası: geçen ısı \(bir kare 2\skW\)$/,
    /^Isı sıcak sudan soğuk suya geçer$/,
    /^Sıcak suyun çıkış sıcaklığı$/,
  ],
  tableEnd: 'Geçiş birimi sayısı NTU',
};
