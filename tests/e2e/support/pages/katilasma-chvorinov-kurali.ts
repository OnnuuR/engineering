import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const riserSize = (page: Page) => page.getByRole('slider', { name: /Besleyicinin çapı/ });
export const thickness = (page: Page) => page.getByRole('slider', { name: /Levhanın kalınlığı/ });
/** Tablonun son satırı: çekme boşluğunun yeri */
export const cavityCell = (page: Page) => page.locator('.readout tbody tr').last().locator('td');

export const KATILASMA: ConceptFixture = {
  key: 'katilasma',
  url: '/makine/imal-usulleri/dokum/katilasma-chvorinov-kurali/',
  topicUrl: '/makine/imal-usulleri/dokum/',
  id: 'me.manufacturing.casting.chvorinov-rule',
  sim: 'casting',
  title: 'Katılaşma: Chvorinov Kuralı ve Besleyici',
  viewChunk: /\/_astro\/CastingView\.[^/]+\.js$/,
  gate: { correct: 'Silindir', wrong: 'Levha', correctId: 'silindir' },
  sliders: [/Geçen süre/, /Besleyicinin çapı/, /Levhanın kalınlığı/],
  demo: { value: '5.5', valueText: /^5,5\sdk$/ },
  liveProbe: 'time',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Göbekte: son sıvı oradadır', exact: true }).click();
      await quiz.getByRole('button', { name: 'Çok az değişir', exact: true }).click();
      await quiz.getByRole('button', { name: /^8\sdk$/ }).click();
    },
    wrong: ['Aramam: kalıp tam doldu', 'İki katına çıkar', /^4\sdk$/],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'esit', card: 'mum' },
  taskAsk: false,
  presets: { calm: 'İnce levha', alert: null },
  advanced: false,
  states: [
    {
      // En yüksek döküm: besleyicinin adı tuvalin tepesinde, süre çubuğu eksenin sonunda.
      name: 'en büyük döküm, bütün metal katıyken',
      async reach(page) {
        await thickness(page).fill('5');
        await riserSize(page).fill('12');
        await slider(page, KATILASMA).fill('12');
        await expect(cavityCell(page)).toHaveText('besleyicide');
      },
    },
    {
      // Payı yetersiz besleyici: iki kesik çizgili boşluk, tabloda en uzun yer metni.
      name: 'boşluğun yeri kesin değilken',
      async reach(page) {
        await thickness(page).fill('2');
        await riserSize(page).fill('5.5');
        await slider(page, KATILASMA).fill('6');
        await expect(cavityCell(page)).toHaveText('yeri kesin değil');
      },
    },
    {
      // Besleyici yok: tablonun ikinci sütunu boş.
      name: 'besleyicisiz levhada',
      async reach(page) {
        await riserSize(page).fill('0');
        await slider(page, KATILASMA).fill('3');
        await expect(cavityCell(page)).toHaveText('levhada');
      },
    },
  ],
  lede: { forbidden: ['küçül', 'yüzey', 'hacim', 'modül', 'besleyici', 'kalın', 'son '], asks: 'nereden geldi, yerini ne belirledi?' },
  units: /\d\u202f(?:cm³|cm|dk)(?!\p{L})/u,
  legend: [
    /^Sıvı metal$/,
    /^Katılaşan metal$/,
    /^Çekme boşluğu: hangi parçada olduğu modelden; boyu ve biçimi temsilîdir$/,
    /^Kesik kenarlı boşluk: modül oranı 1 ile 1,2 arasında, yeri kesin değil$/,
    /^Geçen süre$/,
  ],
  tableEnd: 'Çekme boşluğu',
};
