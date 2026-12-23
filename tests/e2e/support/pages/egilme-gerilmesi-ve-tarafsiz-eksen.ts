import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const EGILME: ConceptFixture = {
  key: 'egilme',
  url: '/makine/mukavemet/egilme/egilme-gerilmesi-ve-tarafsiz-eksen/',
  topicUrl: '/makine/mukavemet/egilme/',
  id: 'me.mechanics-of-materials.bending.flexure-neutral-axis',
  sim: 'flexure',
  title: 'Eğilme Gerilmesi ve Tarafsız Eksen',
  viewChunk: /\/_astro\/FlexureView\.[^/]+\.js$/,
  gate: { correct: 'Artar', wrong: 'Biraz azalır', correctId: 'artar' },
  sliders: [/Gövdenin yüksekliği/, /Gövdenin kalınlığı/, /Eğilme momenti/],
  // Gösteri kapının çıtasını büyütür.
  demo: { value: '10', valueText: /^10\smm$/ },
  // Gövdedeki canlı değerler tarafsız eksenin ve ortanın yeridir; kapının cevabı (gerilme) canlı yazılmaz.
  liveProbe: 'centroid',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^80\sMPa$/ }).click();
      await quiz.getByRole('button', { name: 'Küçülür: I/c büyüdü', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yarısı', exact: true }).click();
    },
    wrong: [/^40\sMPa$/, 'Büyür: malzeme azaldı', 'Aynısı'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'az-malzeme', card: 'i-profil' },
  taskAsk: false,
  presets: { calm: 'T kesit', alert: null },
  advanced: false,
  states: [
    {
      // En ağır kesit: I tabloda en uzun sayıdır.
      name: 'en büyük kesitte',
      async reach(page) {
        await slider(page, EGILME).fill('100');
        await slider(page, EGILME, 1).fill('100');
        await expect(page.locator('.readout tbody td').nth(5)).toHaveText(/^14\.400\.000\smm⁴$/);
      },
    },
    {
      // Moment yok: kiriş düz, kanat yok.
      name: 'momentsiz',
      async reach(page) {
        await slider(page, EGILME, 2).fill('0');
        await expect(page.locator('.readout tbody td').first()).toHaveText(/^0,0\sMPa$/);
      },
    },
  ],
  lede: { forbidden: ['artar', 'azal', 'değiş', 'yarı', 'çıta', 'gövde', 'ekle', 'merkez'], asks: 'gerilmeyi ne belirler?' },
  units: /\d\u202f(?:N·m|MPa|mm²|mm)(?!\p{L})/u,
  legend: [
    /^Çekme: lif uzar$/,
    /^Basma: lif kısalır$/,
    /^Tarafsız eksen: gerilme sıfır$/,
    /^c: en uzak yüzün uzaklığı$/,
    /^Yalnız levhadaki çekme \(aynı M\)$/,
    /^Yüksekliğin ortası$/,
    /^Moment; eğrilik 30 kat büyütülmüş$/,
  ],
  tableEnd: 'Kesit alanı A',
};
