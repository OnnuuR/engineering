import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const YORULMA: ConceptFixture = {
  key: 'yorulma',
  url: '/makine/malzeme-bilimi/yorulma/yorulma-ve-s-n-egrisi/',
  topicUrl: '/makine/malzeme-bilimi/yorulma/',
  id: 'me.materials.fatigue.sn-curve',
  sim: 'fatigue',
  title: 'Yorulma ve S-N Eğrisi',
  viewChunk: /\/_astro\/FatigueView\.[^/]+\.js$/,
  gate: { correct: 'Yaklaşık 188\u202fdk', wrong: 'Yaklaşık 60\u202fdk', correctId: 'uc-kati' },
  sliders: [/Gerilme genliği/],
  demo: { value: '315', valueText: /^315\sMPa$/ },
  liveProbe: 'amplitude',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Aksın yüzeyinde çatlak aramak', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yalnızca çelik mil', exact: true }).click();
      await quiz.getByRole('button', { name: 'Beşte dördüne', exact: true }).click();
    },
    wrong: ['Aksın eğilip eğilmediğini ölçmek', 'İkisi de', 'Onda birine'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'bitmeyen', card: 'vagon' },
  taskAsk: false,
  presets: { calm: 'Çelik, ağır yük', alert: null },
  advanced: false,
  states: [
    {
      // Fitil sağ kenardan okla çıkar, dayanma sınırının adı üstünde durur.
      name: 'çelikte bitmeyen fitilde',
      async reach(page) {
        await slider(page, YORULMA).fill('280');
        await expect(page.locator('.readout tbody td').nth(1)).toHaveText('bitmez');
      },
    },
    {
      // Kaydırıcının aralığı malzemeyle değişir; fitilin ucu eksenin sonuna yakındır.
      name: 'alüminyumda en uzun fitilde',
      async reach(page) {
        await page.getByRole('radio', { name: 'Alüminyum' }).check({ force: true });
        await slider(page, YORULMA).fill('95');
        await expect(page.locator('.readout tbody td').nth(1)).toHaveText(/^648\smilyon çevrim$/);
      },
    },
  ],
  // Cümle neyin belirlediğini sorar: gerilmeyi, çatlağı ve akmayı anmaz.
  lede: { forbidden: ['gerilme', 'genlik', 'çatla', 'akma', 'sınır', 'yorul'], asks: 'kaç tur döneceğini ne belirler?' },
  units: /\d\u202f(?:MPa|dk)(?!\p{L})/u,
  legend: [
    /^Şimdiki fitil: ucu ömrü gösterir$/,
    /^İlk fitil: çelik, 350\sMPa$/,
    /^S-N eğrisi: fitillerin bittiği yer$/,
    /^İnce çizgiler öbür genliklerin fitilleri, noktalı eğri öbür malzeme$/,
    /^Akma dayanımı σ_akma$/,
    /^Ok: fitil çizimin dışında sürer$/,
  ],
  tableEnd: 'Çekme dayanımı σ_ç',
  unmodeled: [{ at: 'predict.options[1].label', token: '60 dk', why: "çeldirici: ömür gerilmeyle orantılı olsaydı 54 dk'nın %10 fazlası; sayfanın derleme testi hesaplar" }],
};
