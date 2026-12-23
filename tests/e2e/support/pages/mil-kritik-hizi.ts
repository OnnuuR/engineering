import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Tablonun bir hücresi, satırın simgesiyle */
const cell = (page: Page, symbol: RegExp) => page.locator('.readout tr', { has: page.locator('.symbol', { hasText: symbol }) }).locator('td');

export const WHIRL: ConceptFixture = {
  key: 'savrulma',
  url: '/makine/makine-elemanlari/miller/mil-kritik-hizi/',
  topicUrl: '/makine/makine-elemanlari/miller/',
  id: 'me.machine-design.shafts.critical-speed',
  sim: 'whirl',
  title: 'Mil Kritik Hızı',
  // Kavisle dolanan mil ve uçtan bakışta ağır yanı.
  viewChunk: /\/_astro\/WhirlView\.[^/]+\.js$/,
  gate: { correct: 'Kavisin iç yanında, eksene yakın', wrong: 'Kavisin dış yanında, eksenden uzakta', correctId: 'ic' },
  sliders: [/Devir sayısı/, /Mil çapı/, /Yatak aralığı/],
  // Gösteri mili kritik hızının içinden, üç katına çıkarır.
  demo: { value: '4500', valueText: /^4500\sd\/dk$/ },
  liveProbe: 'ratio',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Yatakları birbirine yaklaştırmak', exact: true }).click();
      await quiz.getByRole('button', { name: /^5000\sd\/dk$/ }).click();
      await quiz.getByRole('button', { name: 'İşaretin bulunduğu yana', exact: true }).click();
    },
    wrong: ['Diski daha iyi dengelemek', /^1800\sd\/dk$/, 'İşaretin tam karşısına'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'rijit', card: 'kardan' },
  taskAsk: false,
  presets: { calm: 'Kritiğin altında', alert: 'Kritik hızda' },
  advanced: false,
  states: [
    {
      // Kritik hıza çok yakın: uyarı çıkar, kavis en geniştir.
      name: 'kritik hızda',
      async reach(page) {
        await slider(page, WHIRL, 0).fill('1500');
        await expect(page.locator('.alerts .alert--warn')).toContainText('Kritik hıza çok yakın');
        await expect(cell(page, /^y\/e$/)).toHaveText('4,98');
      },
    },
    {
      // Duran milde kavis ve açı yoktur.
      name: 'mil dururken',
      async reach(page) {
        await slider(page, WHIRL, 0).fill('0');
        await expect(cell(page, /^φ$/)).toHaveText('—');
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
  ],
  // Kapı ağır yanın yerini sorar; cümle yalnızca mile ne olacağını sorar.
  lede: { forbidden: ['içeri', 'iç yan', 'dışarı', 'dış yan', 'ağır', 'yarım tur', 'toparlan', 'düzel'], asks: 'mile ne olur?' },
  units: /\d\u202f(?:d\/dk|mm|kg)(?!\p{L})/u,
  legend: [
    /^Mil; y, ortasının eksenden uzaklığı$/,
    /^Ağır yan \(arkadaysa halka\) ve kütle merkezi G; φ, kavisle ağır yanın arasındaki açı$/,
    /^Kavisin dönerken taradığı yer$/,
    /^Dönme ekseni O$/,
    /^Kritik hız; soluk bant ona çok yakın devirler$/,
  ],
  tableEnd: 'Ağır yanın kavisle açısı φ',
};
