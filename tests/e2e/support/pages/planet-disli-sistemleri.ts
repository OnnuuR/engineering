import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Tutulan üyeyi seçer (radyo düğmesi). */
export const hold = (page: Page, member: 'Çember' | 'Kol' | 'Güneş'): Promise<void> =>
  page.locator('.controls').getByRole('radio', { name: member, exact: true }).check({ force: true });

export const PLANETARY: ConceptFixture = {
  key: 'planet',
  url: '/makine/makine-teorisi/disli-dizileri/planet-disli-sistemleri/',
  topicUrl: '/makine/makine-teorisi/disli-dizileri/',
  id: 'me.theory-of-machines.gear-trains.planetary-gears',
  sim: 'planetary',
  title: 'Planet Dişli Sistemleri',
  // Güneş, planet, çember ve kol; planetin okunun izleri.
  viewChunk: /\/_astro\/PlanetaryView\.[^/]+\.js$/,
  gate: { correct: 'İki tur', wrong: 'Bir tur', correctId: 'iki' },
  sliders: [/Girişin turu/, /Güneşin diş sayısı/],
  // Gösteri kolu bir tur döndürür.
  demo: { value: '1', valueText: /^1,00\stur$/ },
  liveProbe: 'ratio',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Güneş tutulunca', exact: true }).click();
      await quiz.getByRole('button', { name: '−4,00', exact: true }).click();
      await quiz.getByRole('button', { name: /^300\sd\/dk$/ }).click();
    },
    wrong: ['İkisinde eşit', /^5,00$/, /^180\sd\/dk$/],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'yavas', card: 'matkap' },
  taskAsk: false,
  presets: { calm: 'Güneşi tut: hızlandırır', alert: null },
  advanced: false,
  states: [
    {
      name: 'kol tutuluyken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Kolu tut: ters çevirir', exact: true }).click();
        await expect(page.locator('.readout tbody tr').last().locator('td')).toHaveText('−3,00');
      },
    },
    {
      // En küçük planet, en uzun sayılar.
      name: 'güneş tutulu, en küçük planetle en çok turda',
      async reach(page) {
        await hold(page, 'Güneş');
        await slider(page, PLANETARY, 1).fill('54');
        await slider(page, PLANETARY, 0).fill('4');
        await expect(page.locator('.readout tbody tr').nth(1).locator('td')).toHaveText(['4,00', '12,00', '16,00']);
      },
    },
  ],
  // Kapının seçenekleri ve cevabın gerekçesi (iki turun toplamı); cümle dolanan dişlinin turunun nasıl sayılacağını sorar.
  lede: { forbidden: ['iki', 'yarım', 'toplam', 'eşit', 'ekle', 'kola göre', 'oran'], asks: 'turunu nasıl sayarsın?' },
  units: /\d\u202fd\/dk(?!\p{L})/u,
  legend: [
    /^Planete boyalı ok; soluklar son dolanmanın çeyrekleri$/,
    /^Kol ve kolun turu$/,
    /^Planetin kola göre turu$/,
    /^Güneş$/,
    /^Planet$/,
    /^Çember$/,
    /^Taralı: tutulan üye$/,
  ],
  tableEnd: 'Çevrim oranı i',
};
