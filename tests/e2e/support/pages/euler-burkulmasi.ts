import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Uç bağlantısı, kesit ve malzeme düğmeleri (radyo). */
export const pickOption = (page: Page, name: string | RegExp): Promise<void> =>
  page.locator('.controls').getByRole('radio', { name, exact: true }).check({ force: true });

export const EULER: ConceptFixture = {
  key: 'euler',
  url: '/makine/mukavemet/burkulma/euler-burkulmasi/',
  topicUrl: '/makine/mukavemet/burkulma/',
  id: 'me.mechanics-of-materials.buckling.euler-buckling',
  sim: 'buckling',
  title: 'Euler Burkulması',
  // Onuncu simülasyon: basılan narin kolon ve yük göstergesi.
  viewChunk: /\/_astro\/BucklingView\.[^/]+\.js$/,
  gate: { correct: 'Aynı kalır', wrong: 'İki katına çıkar', correctId: 'ayni' },
  sliders: [/Kolonun üstündeki yük/, /Kolonun boyu/],
  demo: { value: '14', valueText: /^14,0\skN$/ },
  liveProbe: 'load',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Çelik henüz akmamıştı; düz duruş kararsızlaştı', exact: true }).click();
      await quiz.getByRole('button', { name: /^Yaklaşık 29\skN'da$/ }).click();
      await quiz.getByRole('button', { name: /^10\smm'lik kenarı yönünde$/ }).click();
    },
    wrong: ['Çelik aktı; kolon yumuşadığı için eğildi', /^Yine 10\skN'da$/, 'İkisi de, şansa bağlı'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'tasit', card: 'iskele' },
  taskAsk: false,
  presets: { calm: 'Üst ucu serbest', alert: 'Bodur kolon' },
  advanced: true,
  states: [
    {
      // En uzun konsol burkulmuş: kolon göstergeye en çok burada yaklaşır, uyarı açıktır.
      name: 'burkulmuş en uzun konsolda',
      async reach(page) {
        await pickOption(page, 'Bir ucu serbest');
        await slider(page, EULER, 1).fill('2');
        await slider(page, EULER).fill('80');
        await expect(page.locator('.alerts .alert--bad')).toContainText('Burkuldu.');
      },
    },
    {
      // Bodur kolon ezilmiş: Euler sayısı yazılmaz, uyarının en uzun hâli.
      name: 'ezilmiş bodur kolonda',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Bodur kolon', exact: true }).click();
        await expect(page.locator('.alerts .alert--warn')).toContainText('Euler burada geçersiz');
        await slider(page, EULER).fill('80');
        await expect(page.locator('.alerts .alert--bad')).toContainText('kolon ezildi');
        await expect(page.locator('.readout tbody td').first()).toHaveText('—');
      },
    },
  ],
  // Kapının sorduğu değişiklik (dayanım) ve seçeneklerin yönleri; cümle yükü neyin belirlediğini sorar.
  lede: { forbidden: ['aynı', 'değiş', 'dayan', 'akma', 'iki kat', 'artar', 'rijit'], asks: 'o yükü ne belirler?' },
  units: /\d\u202f(?:kN|MPa|GPa|mm|m)(?!\p{L})/u,
  legend: [
    /^Yük P; göstergede dolu kısım, üst uç 80\skN$/,
    /^Etkin boy KL: yarım dalganın boyu; konsolda yarısı görünür$/,
    /^Kolon: yana sapması 10 kat büyütülmüş$/,
    /^Kesitte kesikli çizgi: en küçük I'nın ekseni$/,
  ],
  tableEnd: 'Ezilme yükü A·σ_akma',
};
