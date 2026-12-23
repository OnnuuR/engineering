import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Aranan çubuğun düğmesi (yerel radyo düğmesi görünmez, etiketine basılır) */
export const pickBar = (page: Page, name: 'Üst başlık' | 'Çapraz' | 'Alt başlık'): Promise<void> =>
  page.locator('.controls').getByRole('radio', { name, exact: true }).check({ force: true });
/** Okuma tablosunun değerleri, sırasıyla */
export const readings = (page: Page): Promise<string[]> =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));

export const KAFES: ConceptFixture = {
  key: 'kafes',
  url: '/makine/statik/kafes-sistemler/kafes-kesim-yontemi/',
  topicUrl: '/makine/statik/kafes-sistemler/',
  id: 'me.statics.structures.method-of-sections',
  sim: 'truss',
  title: 'Kafes Sistemler: Kesim Yöntemi',
  viewChunk: /\/_astro\/TrussView\.[^/]+\.js$/,
  gate: { correct: 'Baştan sona aynı kalır', wrong: 'Yüke yaklaştıkça büyür', correctId: 'ayni' },
  sliders: [/Kesilen çapraz/, /Yükün yeri/],
  demo: { value: '4', valueText: /^soldan 4\. çapraz$/ },
  liveProbe: 'cut',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Onları boş verir, momenti yazarım', exact: true }).click();
      await quiz.getByRole('button', { name: /^40\skN ile basılıyor, ok ters döner$/ }).click();
      await quiz.getByRole('button', { name: 'Hiç: soldaki düşey toplam sıfır', exact: true }).click();
    },
    // Her biri bağlı olduğu yanılgının cevabı: düğüm düğüm çözmek; eksi hatadır; yüke yakın olan çok zorlanır.
    wrong: ['Önce o 14 çubuğu sırayla çözerim', 'Bir işaret yanlış, hesabı yenilerim', 'En çok onlar: iki yüke de yakınlar'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'basma', card: 'ustbaslik' },
  taskAsk: false,
  presets: { calm: 'Yük kenarda', alert: null },
  advanced: false,
  states: [
    {
      // Raptiye sol parçanın dışında; iki moment kolu, en uzun denklem ve en kısa ok birlikte.
      name: 'alt başlık aranırken, iki moment koluyla',
      async reach(page) {
        await pickBar(page, 'Alt başlık');
        await slider(page, KAFES, 1).fill('3');
        await slider(page, KAFES).fill('7');
        await expect.poll(() => readings(page)).toEqual(['18 kN', '−6 kN', '9 kN·m', '4,5 kN', 'çekme']);
      },
    },
    {
      name: 'üst başlık en çok basılırken',
      async reach(page) {
        await pickBar(page, 'Üst başlık');
        await slider(page, KAFES, 1).fill('6');
        await slider(page, KAFES).fill('4');
        await expect.poll(() => readings(page)).toEqual(['12 kN', '12 kN', '72 kN·m', '−36 kN', 'basma']);
      },
    },
  ],
  lede: { forbidden: ['aynı', 'değiş', 'eşit', 'mesnet', 'yük', 'moment', 'kes'], asks: 'hepsini sırayla hesaplamak zorunda mısın?' },
  units: /\d\u202f(?:kN·m|kN|m)(?!\p{L})/u,
  legend: [
    /^Çekme: ok kesik uçtan dışarı$/,
    /^Basma: ok kesik uca doğru$/,
    /^Raptiye: moment aldığın nokta$/,
    /^Kesim: altta yakından, sağı soluk$/,
    /^Yük ve mesnet tepkileri$/,
    /^Üstte renkli çubuk: kalınlığı kuvveti kadar$/,
  ],
  tableEnd: 'Çekme mi, basma mı?',
};
