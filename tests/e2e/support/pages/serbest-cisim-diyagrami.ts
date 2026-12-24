import { expect, type Page } from '@playwright/test';
import { quizOf, type ConceptFixture } from '../fixture';

/** Kolun diyagramında bir seçimi yapar: önce kesimin düğmesi, sonra kuvvetin düğmesi. */
export async function chooseForce(page: Page, site: 'Mafsal' | 'Halat' | 'Askı' | 'Başka', force: string): Promise<void> {
  await page.locator('.build .site', { hasText: site }).click();
  const pick = page.locator('.build .pick', { hasText: force });
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
}
export const dropArm = (page: Page) => page.getByRole('button', { name: 'Kolu bırak', exact: true }).click();

export const SERBEST: ConceptFixture = {
  key: 'serbest-cisim',
  url: '/makine/statik/denge/serbest-cisim-diyagrami/',
  topicUrl: '/makine/statik/denge/',
  id: 'me.statics.equilibrium.free-body-diagram',
  sim: 'freebody',
  title: 'Serbest Cisim Diyagramı',
  viewChunk: /\/_astro\/FreebodyView\.[^/]+\.js$/,
  gate: { correct: 'Yukarı ve duvardan uzağa iterim', wrong: 'Yalnızca yukarı iterim', correctId: 'uzaga' },
  sliders: [/Kolu çevresinden ayır/, /Tabelanın mafsaldan uzaklığı/],
  demo: { value: '6', valueText: /^kol ayrıldı$/ },
  liveProbe: 'cuts',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Yatay, duvardan odaya doğru', exact: true }).click();
      await quiz.getByRole('button', { name: /^150\sN$/ }).click();
      await quiz.getByRole('button', { name: 'Hiçbiri çizilmez, sınır onları kesmez', exact: true }).click();
    },
    wrong: ['Yatay, odadan duvara doğru', /^200\sN$/, 'İkisi de çizilir, toplamları sıfırdır'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'kur', card: 'vinc' },
  taskAsk: false,
  presets: { calm: 'Halat kopmuş', alert: null },
  advanced: false,
  states: [
    {
      name: 'yanlış kuvvetle ikinci kez bırakılmış',
      async reach(page) {
        await chooseForce(page, 'Mafsal', 'İki bileşen ve bir moment');
        await dropArm(page);
        await expect(page.locator('.build .verdict')).toContainText('Bu, kolun diyagramı değil.');
        await page.getByRole('button', { name: 'Kolu yeniden tut', exact: true }).click();
        await dropArm(page);
        await expect(page.locator('.build .verdict')).toContainText('Kesim 1: mafsal moment uygulayamaz.');
      },
    },
    {
      name: 'diyagram tamamken',
      async reach(page) {
        await chooseForce(page, 'Mafsal', 'İki bileşen: yatay ve düşey');
        await chooseForce(page, 'Halat', 'Halat boyunca çeken');
        await chooseForce(page, 'Askı', 'Aşağı bir kuvvet');
        await chooseForce(page, 'Başka', 'Kolun ağırlığı');
        await dropArm(page);
        await expect(page.locator('.build .verdict')).toContainText('Kol duruyor: diyagram tamam.');
      },
    },
  ],
  lede: { forbidden: ['yukarı', 'duvar', 'iter', 'çeker'], asks: 'ona tam olarak ne yapıyor?' },
  units: /\d\u202f(?:N|m)(?!\p{L})/u,
  legend: [],
  tableEnd: 'ΣM_A',
};
