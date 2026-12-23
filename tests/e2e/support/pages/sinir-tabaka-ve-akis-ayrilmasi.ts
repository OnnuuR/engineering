import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const SINIR_TABAKA: ConceptFixture = {
  key: 'sinir-tabaka',
  url: '/makine/akiskanlar-mekanigi/sinir-tabaka-ve-dis-akis/sinir-tabaka-ve-akis-ayrilmasi/',
  topicUrl: '/makine/akiskanlar-mekanigi/sinir-tabaka-ve-dis-akis/',
  id: 'me.fluid-mechanics.external-flow.boundary-layer-separation',
  sim: 'boundarylayer',
  title: 'Sınır Tabaka ve Akış Ayrılması',
  viewChunk: /\/_astro\/BoundarylayerView\.[^/]+\.js$/,
  gate: { correct: 'Düzgün akanda', wrong: 'Karışık akanda', correctId: 'duzgun' },
  sliders: [/Basınç yokuşu/, /Serbest akım hızı/],
  demo: { value: '50', valueText: /^%50$/ },
  liveProbe: 'thickTurb',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Yalnızca A tünelinde', exact: true }).click();
      await quiz.getByRole('button', { name: 'Laminer: Re geçiş değerinin altında', exact: true }).click();
      await quiz.getByRole('button', { name: 'Gerçeğinden daha önde', exact: true }).click();
    },
    wrong: ['Yalnızca B tünelinde', "Türbülanslı: Re 2300'ün çok üstünde", 'Gerçeğinden daha arkada'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'yalniz-laminer', card: 'golf' },
  taskAsk: false,
  presets: { calm: 'Hafif yokuş', alert: null },
  advanced: false,
  states: [
    {
      // Ayrılma yok: kalınlık ölçüsü ve düz basınç çizgisi; tablonun üç satırında sayı yoktur.
      name: 'yokuş yokken',
      async reach(page) {
        await slider(page, SINIR_TABAKA).fill('0');
        await expect(page.locator('.readout tbody td').first()).toHaveText('yok');
      },
    },
    {
      // En dik yokuş, en yavaş hava: iki etiket en yakın, tepe en alçak.
      name: 'en dik yokuşta, en yavaş havada',
      async reach(page) {
        await slider(page, SINIR_TABAKA).fill('60');
        await slider(page, SINIR_TABAKA, 1).fill('4');
        await expect(page.locator('.readout tbody td').nth(1)).toHaveText(/^≈\s0,44\sm$/);
      },
    },
  ],
  lede: { forbidden: ['laminer', 'türbülans', 'basınç', 'dip', 'yokuş', 'geri'], asks: 'hava yüzeyi neden bırakır, nerede?' },
  units: /\d\u202f(?:m\/s|mm|Pa|m)(?!\p{L})/u,
  legend: [
    /^Hız; kalın ok yüzeyin dibi$/,
    /^Geri akış \(biçimi şematik\)$/,
    /^Tabakanın kenarı \(büyütülmüş\)$/,
    /^Ayrılma noktası ve tepedeki yeri$/,
    /^Zımpara şeridi$/,
  ],
  tableEnd: 'Levhanın sonunda Re',
};
