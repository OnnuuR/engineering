import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Bakış ve malzeme düğmeleri (radyo). */
export const pick = (page: Page, name: string | RegExp): Promise<void> => page.locator('.controls').getByRole('radio', { name }).check({ force: true });

export const TENSILE: ConceptFixture = {
  key: 'tensile',
  url: '/makine/mukavemet/gerilme-ve-sekil-degistirme/gerilme-sekil-degistirme-egrisi/',
  topicUrl: '/makine/mukavemet/gerilme-ve-sekil-degistirme/',
  id: 'me.mechanics-of-materials.stress-and-strain.stress-strain-curve',
  sim: 'tensile',
  title: 'Gerilme-Şekil Değiştirme Eğrisi',
  viewChunk: /\/_astro\/TensileView\.[^/]+\.js$/,
  gate: { correct: "337\u202fMPa'da", wrong: "Yine 280\u202fMPa'da", correctId: 'biraktigi' },
  // İlki gösterinin oynattığıdır; ekranda çekme kaydırıcısı üsttedir.
  sliders: [/Yükün bırakılan payı/, /Çubuğu çek/],
  demo: { value: '100', valueText: /^%100$/ },
  liveProbe: 'strain',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'İkisi eşit uzar', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yalnızca hiç çekilmemişte', exact: true }).click();
      await quiz.getByRole('button', { name: 'Arttı, çünkü alan daha çok azaldı', exact: true }).click();
    },
    wrong: [/^280\sMPa'da akan$/, 'Yalnızca önceden çekilmişte', 'Azaldı, çünkü kuvvet düştü'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'pekles', card: 'tel' },
  taskAsk: false,
  // Hiçbir hazır ayar uyarı açmaz; tek uyarı kopan çubuğunkidir (`states`).
  presets: { calm: 'Yüksek dayanımlı çelik', alert: null },
  advanced: true,
  states: [
    {
      // Bütün eğri: öbür lejant, boyun ve gerçek gerilme.
      name: 'boyun verirken',
      async reach(page) {
        await pick(page, 'Bütün eğri');
        await slider(page, TENSILE, 1).fill('24');
        await expect(page.locator('.readout tbody td').first()).toHaveText('boyun veriyor');
      },
    },
    {
      name: 'çubuk koptuğunda',
      async reach(page) {
        await pick(page, 'Bütün eğri');
        await slider(page, TENSILE, 1).fill('26');
        await expect(page.locator('.alerts .alert--bad')).toContainText('koptu');
      },
    },
  ],
  lede: { forbidden: ['aynı', 'yüksel', 'daha', 'düş', 'zayıf', 'pekleş', 'akma'], asks: 'yeniden yüklenince nasıl davranır?' },
  units: /\d\u202f(?:MPa|GPa|mm)(?!\p{L})/u,
  legend: [
    /^Çekerken izlenen eğri$/,
    /^Elastik yol ve çubuğun elastik payı$/,
    /^Kalıcı uzama$/,
    /^Çubuğun durumu; altındaki ip çubuğun ucuna iner$/,
  ],
  tableEnd: 'En ince kesitte gerçek gerilme',
};
