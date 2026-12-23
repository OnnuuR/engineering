import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const BURULMA: ConceptFixture = {
  key: 'burulma',
  url: '/makine/mukavemet/burulma/burulma/',
  topicUrl: '/makine/mukavemet/burulma/',
  id: 'me.mechanics-of-materials.torsion.shaft-torsion',
  sim: 'torsion',
  title: 'Burulma: Milin İçindeki Kayma',
  viewChunk: /\/_astro\/TorsionView\.[^/]+\.js$/,
  gate: { correct: 'On beşte bir artar', wrong: 'Üçte bir artar', correctId: 'on-beste-bir' },
  // İlki gösterinin oynattığı oran, ikincisi tork; dış çapın kaydırıcısını sayfanın kendi testleri oynatır.
  sliders: [/İç çapın dış çapa oranı/, /^Tork/],
  demo: { value: '0.5', valueText: /^0,50$/ },
  // Kapının cevabı en büyük gerilmedir: canlı yazılmaz; gövdede yalnızca dönme açısı canlıdır.
  liveProbe: 'phi',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^30\sMPa$/ }).click();
      await quiz.getByRole('button', { name: 'Boşluklu milin', exact: true }).click();
      await quiz.getByRole('button', { name: /^800\sN·m$/ }).click();
    },
    // Her biri bağlı olduğu yanılgının cevabı: eşit yayılan gerilme; hep daha zayıf boşluklu mil; yarıya inen gerilme.
    wrong: [/^60\sMPa$/, 'Dolu milin', /^200\sN·m$/],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'hafif', card: 'kardan' },
  taskAsk: false,
  presets: { calm: 'İnce cidar', alert: null },
  advanced: false,
  states: [
    {
      // En büyük göbek, en kısa oklar ve en uzun gerilme çubuğu birlikte.
      name: 'en kalın ve en ince cidarlı milde',
      async reach(page) {
        await slider(page, BURULMA).fill('0.8');
        await page.getByRole('slider', { name: /^Dış çap/ }).fill('70');
        await expect(page.locator('.readout tbody tr').last().locator('td').first()).toHaveText(/^10,88\skg$/);
      },
    },
    {
      name: 'tork yokken',
      async reach(page) {
        await slider(page, BURULMA, 1).fill('0');
        await expect(page.locator('.readout tbody tr').first().locator('td').first()).toHaveText(/^0,0\sMPa$/);
      },
    },
  ],
  lede: { forbidden: ['gerilme', 'göbek', 'kabuk', 'hafif', 'zayıf', 'dayan', 'az ', 'dönme'], asks: 'dolu olsaydı ne değişirdi?' },
  units: /\d\u202f(?:N·m|MPa|GPa|mm|kg|kW)(?!\p{L})/u,
  legend: [
    /^Halkaların mavisi: dolu milde taşıdıkları tork payı, içten dışa %0,4, %5,9, %25,4 ve %68,4$/,
    /^Kayma gerilmesi: okun boyu gerilmeyle orantılı; çubuk, aynı dış çaplı dolu mile oranı$/,
    /^Boya çizgisi: tork yokken düz; dönme çizimde 10 kat büyütülür$/,
    /^Kalan kütle; iki çubukta da %100, aynı dış çaplı dolu mildir$/,
  ],
  tableEnd: 'Kütle',
  unmodeled: [
    { at: 'sim.presets[0].description', token: '47,7 MPa', why: "Aynı kütledeki 40 mm'lik dolu milin (açılışın) gerilmesi; ayarın durumunda yazmaz. Derleme testi modelden hesaplar." },
  ],
};
