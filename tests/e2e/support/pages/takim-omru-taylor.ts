import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Tablodaki "Saatte çıkan parça" hücresi */
const parts = (page: Page) => page.locator('.readout tr', { has: page.locator('.symbol', { hasText: /^P$/ }) }).locator('td');

export const TAYLOR: ConceptFixture = {
  key: 'taylor',
  url: '/makine/imal-usulleri/talasli-imalat/takim-omru-taylor/',
  topicUrl: '/makine/imal-usulleri/talasli-imalat/',
  id: 'me.manufacturing.machining.taylor-tool-life',
  sim: 'toollife',
  title: 'Takım Ömrü: Taylor Denklemi',
  // Bir saatin şeridi, parça yığını ve hız-parça eğrisi.
  viewChunk: /\/_astro\/ToollifeView\.[^/]+\.js$/,
  gate: { correct: 'Yarıya iner', wrong: 'İki katına çıkar', correctId: 'yariya' },
  sliders: [/Kesme hızı/, /Uç değiştirme süresi/],
  // Gösteri hızı iki katına çıkarır.
  demo: { value: '500', valueText: /^500\sm\/dk$/ },
  liveProbe: 'life',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^15\sdk$/ }).click();
      await quiz.getByRole('button', { name: 'Düşmeli', exact: true }).click();
      await quiz.getByRole('button', { name: /^Ucu 15\sdk dayanan$/ }).click();
    },
    wrong: [/^20\sdk$/, 'Artmalı', /^Ucu 60\sdk dayanan$/],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'uzun-degisim', card: 'freze' },
  taskAsk: false,
  // Aralık geçerlilik sınırının içinde kalır: hiçbir durumda uyarı yoktur.
  presets: { calm: 'Yavaş kesim', alert: null },
  advanced: false,
  states: [
    {
      // En yüksek yığın; bayrak grafiğin en üstünde.
      name: 'en çok parçada',
      async reach(page) {
        await slider(page, TAYLOR, 0).fill('380');
        await slider(page, TAYLOR, 1).fill('1');
        await expect(slider(page, TAYLOR, 1)).toHaveAttribute('aria-valuetext', /^1\sdk$/);
        await expect(parts(page)).toHaveText('142,5');
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // En kısa yığın; şeridin neredeyse tamamı uç değişimi.
      name: 'en az parçada',
      async reach(page) {
        await slider(page, TAYLOR, 0).fill('500');
        await slider(page, TAYLOR, 1).fill('10');
        await expect(parts(page)).toHaveText('22,7');
      },
    },
  ],
  // Kapının seçenekleri (iki katına çıkar, artar, yarıya iner); cümle hızı sorar.
  lede: { forbidden: ['yarı', 'azal', 'düş', 'artar', 'iki kat', 'uç değiş'], asks: 'hangi hız verir?' },
  units: /\d\u202f(?:dk|m\/dk)(?!\p{L})/u,
  legend: [
    /^Uç kesiyor; dolan üçgen uçtaki aşınmadır, sınıra varınca uç değişir$/,
    /^Uç değişiyor$/,
    /^Çıkan parça: her kare bir parça, nokta aynı sayı$/,
    /^Eğri: bu uç değiştirme süresinde her hızın verdiği parça$/,
    /^Bayrak: en çok parçayı veren hız$/,
    /^Kesik çizgi: uç hiç aşınmasaydı$/,
  ],
  tableEnd: 'En çok parçayı veren ömür 3·t_d',
};
