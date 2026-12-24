import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const GERI_YAYLANMA: ConceptFixture = {
  key: 'geri-yaylanma',
  url: '/makine/imal-usulleri/plastik-sekil-verme/geri-yaylanma/',
  topicUrl: '/makine/imal-usulleri/plastik-sekil-verme/',
  id: 'me.manufacturing.metal-forming.springback',
  sim: 'springback',
  title: 'Geri Yaylanma',
  viewChunk: /\/_astro\/SpringbackView\.[^/]+\.js$/,
  gate: { correct: 'Alüminyum', wrong: 'Çelik', correctId: 'aluminyum' },
  sliders: [/Yükün bırakılan payı/, /Kalıbın bükme yarıçapı/, /Kalıbın bükme açısı/],
  demo: { value: '100', valueText: /^%100$/ },
  liveProbe: 'strongAngle',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: "63°'lik kalıbı", exact: true }).click();
      await quiz.getByRole('button', { name: 'İkisi aynı kadar', exact: true }).click();
      await quiz.getByRole('button', { name: /^1\smm'lik sac$/ }).click();
    },
    wrong: ["60°'lik kalıbı", 'Çelik sac', /^2\smm'lik sac$/],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'duzelt', card: 'kaput' },
  taskAsk: false,
  presets: { calm: 'Dar büküm', alert: null },
  advanced: false,
  states: [
    {
      // En uzun sayılar ve en geniş açılma: tuvalde kol iletkinin öbür yanına geçer.
      name: 'en geniş yarıçap ve en büyük kalıp açısıyla',
      async reach(page) {
        await bend(page, { release: 100, radius: 40, die: 120 });
        await expect(angleCells(page)).toHaveText(['109,9°', '99,9°', '91,4°']);
      },
    },
    {
      // İki ok birden: yük sürüyor, sac yarı yoldadır.
      name: 'yükün yarısı bırakılmışken',
      async reach(page) {
        await bend(page, { release: 50, radius: 40, die: 80 });
        await expect(angleCells(page)).toHaveText(['76,6°', '73,3°', '70,5°']);
      },
    },
  ],
  lede: { forbidden: ['rijit', 'elast', 'akma', 'yarıçap', 'dayanım', 'modül', 'fazla'], asks: 'ne kadar geri geleceğini ne belirler?' },
  units: /\d\u202f(?:mm|MPa|GPa)(?!\p{L})/u,
  legend: [/^Çelik$/, /^Yüksek dayanımlı çelik$/, /^Alüminyum$/, /^Üç sac üst üste: aynı kalıpta sırayla bükülürler$/, /^Kalıbın bükme açısı$/],
  tableEnd: 'Geri yaylanma θ_k − θ',
};

/** Tablodaki "Bükme açısı" satırının üç hücresi */
export const angleCells = (page: Page) => page.locator('.readout tbody tr').nth(4).locator('td');

/** Üç kaydırıcıyı bir duruma getirir. */
export async function bend(page: Page, state: { release: number; radius: number; die: number }): Promise<void> {
  for (const [index, value] of [state.release, state.radius, state.die].entries()) await slider(page, GERI_YAYLANMA, index).fill(String(value));
}
