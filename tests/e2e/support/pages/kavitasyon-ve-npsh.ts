import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Tablonun bir satırı, başlığıyla; başlık simgesiyle biter ("Eldeki NPSH NPSHa"). */
export const cellOf = (page: Page, heading: string) => page.locator('.readout tbody tr').filter({ has: page.getByRole('rowheader', { name: heading }) }).locator('td');

export const NPSH: ConceptFixture = {
  key: 'kavitasyon',
  url: '/makine/akiskanlar-mekanigi/pompalar-ve-kavitasyon/kavitasyon-ve-npsh/',
  topicUrl: '/makine/akiskanlar-mekanigi/pompalar-ve-kavitasyon/',
  id: 'me.fluid-mechanics.pumps.cavitation-npsh',
  sim: 'npsh',
  title: 'Kavitasyon ve NPSH',
  // Tesisat kesiti ve altında basınç vadisi; buhar basıncı düzeyi.
  viewChunk: /\/_astro\/NpshView\.[^/]+\.js$/,
  gate: { correct: 'Basmaz: su daha emme borusunda kaynar', wrong: 'Basar, daha da kolay: sıcak su daha akıcıdır', correctId: 'kaynar' },
  sliders: [/Suyun sıcaklığı/, /Pompanın yüksekliği/],
  // Gösteri depodaki suyu ısıtır.
  demo: { value: '90', valueText: /^90\s°C$/ },
  liveProbe: 'pv',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Vananın çıkışında', exact: true }).click();
      await quiz.getByRole('button', { name: 'Küçülür', exact: true }).click();
      await quiz.getByRole('button', { name: 'Emme borusunu daha kalınıyla değiştirmek', exact: true }).click();
    },
    wrong: ['Dar aralıkta', 'Aynı kalır', 'Motorunu daha güçlüsüyle değiştirmek'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'sicak', card: 'kazan' },
  taskAsk: false,
  presets: { calm: 'Pay çok az', alert: null },
  advanced: false,
  states: [
    {
      name: 'çark gözünde kavitasyon varken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Pompa çok yukarıda', exact: true }).click();
        await expect(cellOf(page, 'Durum')).toHaveText('Çark gözünde kavitasyon');
      },
    },
    {
      // En sıcak su, en alçak pompa: buhar basıncı düzeyi en yukarıda, vadi onun da üstünde.
      name: 'en sıcak su ve en alçak pompayla',
      async reach(page) {
        await slider(page, NPSH, 0).fill('95');
        await slider(page, NPSH, 1).fill('-4');
        await expect(cellOf(page, 'Eldeki NPSH')).toHaveText(/^4,70\sm$/);
      },
    },
  ],
  // Kapının cevabı suyun boruda kaynamasıdır; cümle metali neyin oyduğunu sorar.
  lede: { forbidden: ['kayna', 'buhar', 'ısın', 'ısıt', 'kabarcık', 'basınç', 'çök'], asks: 'metali ne oydu?' },
  units: /\d\u202fkPa(?!\p{L})/u,
  legend: [
    /^Suyun yolu boyunca mutlak basınç yükü$/,
    /^Buhar basıncı düzeyi: çizgi buna inince su kaynar$/,
    /^NPSH_a: girişte düzeyi aşan basınç$/,
    /^NPSH_r: vadinin derinliği$/,
    /^Kesik çizgi: su kaynamasaydı$/,
    /^Çökme: metalin oyulduğu yer$/,
  ],
  tableEnd: 'Durum',
};
