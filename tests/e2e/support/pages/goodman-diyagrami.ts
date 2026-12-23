import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Hazır ayar düğmesi */
export const preset = (page: Page, name: string): Promise<void> => page.locator('.controls').getByRole('button', { name, exact: true }).click();

export const GOODMAN: ConceptFixture = {
  key: 'goodman',
  url: '/makine/makine-elemanlari/yorulma/goodman-diyagrami/',
  topicUrl: '/makine/makine-elemanlari/yorulma/',
  id: 'me.machine-design.fatigue.goodman-diagram',
  sim: 'goodman',
  title: 'Yorulma Tasarımı: Goodman Diyagramı',
  // Üstte gerilmenin dalgası, altta tavanı sağa alçalan çatı katı ve zıplayan figür.
  viewChunk: /\/_astro\/GoodmanView\.[^/]+\.js$/,
  gate: { correct: 'A: daha geniş salınıyor', wrong: 'B: daha yükseğe çıkıyor', correctId: 'a' },
  sliders: [/Ortalama gerilme/, /Gerilme genliği/, /Dayanma sınırı/],
  // Gösteri kapının B parçasını sağa yürütür.
  demo: { value: '250', valueText: /^250\sMPa$/ },
  liveProbe: 'mean',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: "σ_D'nin dörtte üçü", exact: true }).click();
      await quiz.getByRole('button', { name: 'Artar, genlik küçülür', exact: true }).click();
      await quiz.getByRole('button', { name: "Yorulma emniyeti 1'in altındaydı", exact: true }).click();
    },
    wrong: ["σ_D'nin tamamı", 'Değişmez, tepe aynıdır', 'Gerilme bir an akmayı aşmıştı'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'sigdir', card: 'dovme' },
  taskAsk: false,
  presets: { calm: 'Tam değişken', alert: 'Yüksek ortalama' },
  advanced: false,
  states: [
    {
      name: 'figür tavanı delince',
      async reach(page) {
        await preset(page, 'Pürüzlü yüzey');
        await expect(page.locator('.alerts .alert--bad')).toContainText('Figür tavanı deldi: parça yorulur.');
      },
    },
    {
      // Aralığın ucu: figür en sağda ve en yüksekte, tavan da akma duvarı da aşılmış.
      name: 'ilk çevrimde akınca',
      async reach(page) {
        await slider(page, GOODMAN, 0).fill('400');
        await slider(page, GOODMAN, 1).fill('250');
        await expect(page.locator('.alerts .alert--bad')).toContainText('İlk çevrimde akar: en büyük gerilme 650');
      },
    },
  ],
  // Kapının seçenekleri ve gerekçeleri; cümle yalnızca bir tavan olduğunu söyler.
  lede: { forbidden: ['genlik', 'genliğ', 'salın', 'ortalama', 'tepe', 'akma', 'geniş', 'gerilme'], asks: 'o tavanı ne alçaltır?' },
  units: /\d\u202fMPa(?!\p{L})/u,
  legend: [
    /^Ortalama: dalganın orta çizgisi, figürün durduğu yer$/,
    /^Genlik: ortadan uca, figürün zıpladığı yükseklik$/,
    /^Goodman tavanı$/,
    /^Akma duvarı$/,
    /^Işın: önce neye çarparsa geçerli emniyet odur$/,
    /^Soluk figür: sorudaki A parçası, gösteri boyunca$/,
  ],
  tableEnd: 'Geçerli emniyet, küçük olan S',
  unmodeled: ['predict.prompt', 'predict.options[0].feedback', 'predict.options[1].feedback'].map((at) => ({
    at,
    token: '180 MPa',
    why: 'Kapının A parçasının genliği; simülasyon açılışta ve gösteride B parçasının genliğindedir.',
  })),
};
