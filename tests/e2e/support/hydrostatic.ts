import type { Locator, Page } from '@playwright/test';
import { computeLayout, type Layout } from '@/components/sims/hydrostatic/geometry';
import { formatById } from '@/lib/sim/display';
import { hydrostaticSim, type HydrostaticParams } from '@/lib/sim/hydrostatic.sim';
import { canvas } from './canvas';
import {
  demoFinishedOn,
  expectBenchOnOneScreenOf,
  finishQuizOf,
  HIDROSTATIK,
  markBuildTimeValuesOf,
  openAdvanced,
  openGateAfterDemoOf,
  openGateOf,
  predictOn,
  slider,
} from './concepts';

/**
 * Hidrostatik Basınç sayfasına bağlanmış yardımcılar ve depo çizimini okuyan parçalar. Sayfaya
 * özgü bilgi `support/pages/hidrostatik-basinc.ts` içindeki `HIDROSTATIK` fikstüründedir.
 *
 * Çizim durağandır ve durum değişince eşzamanlı yeniden çizilir: tuvali okumadan önce ekrana
 * getirmek ya da kare beklemek gerekmez (Venturi görünümünün aksine).
 */
export const PAGE = HIDROSTATIK.url;
export const PAGE_ID = HIDROSTATIK.id;

export const areaSlider = (page: Page): Locator => slider(page, HIDROSTATIK, 0);
export const levelSlider = (page: Page): Locator => slider(page, HIDROSTATIK, 1);

export const predict = (page: Page, answer?: string): Promise<void> => predictOn(page, HIDROSTATIK, answer);
export const openGate = (page: Page, answer?: string): Promise<void> => openGateOf(page, HIDROSTATIK, answer);
export const openGateAfterDemo = (page: Page): Promise<void> => openGateAfterDemoOf(page, HIDROSTATIK);
export const demoFinished = (page: Page): Promise<void> => demoFinishedOn(page, HIDROSTATIK);
export const finishQuiz = (page: Page): Promise<void> => finishQuizOf(page, HIDROSTATIK);
export const markBuildTimeValues = (page: Page): Promise<void> => markBuildTimeValuesOf(page, HIDROSTATIK);
export const expectBenchOnOneScreen = (page: Page, beside?: Locator): Promise<void> =>
  expectBenchOnOneScreenOf(page, HIDROSTATIK, beside);

const FLUID_LABELS: Readonly<Record<HydrostaticParams['fluid'], string>> = { water: 'Su', gasoline: 'Benzin' };

/** Sıvıyı "Gelişmiş" altındaki seçimle değiştirir. */
export async function selectFluid(page: Page, fluid: HydrostaticParams['fluid']): Promise<void> {
  await openAdvanced(page);
  await page.locator('label.segment', { hasText: FLUID_LABELS[fluid] }).click();
}

/** Simülasyonu, öğrencinin kullandığı kontrollerle verilen duruma getirir. */
export async function setState(page: Page, state: HydrostaticParams): Promise<void> {
  await areaSlider(page).fill(String(state.a2));
  await levelSlider(page).fill(String(state.h));
  await selectFluid(page, state.fluid);
}

/** Büyüklüğün, modelin o durumda yazacağı metni (birimiyle); tuval, tablo ve metin aynısını gösterir. */
export const valueIn = (state: HydrostaticParams, id: string): string =>
  formatById(hydrostaticSim, hydrostaticSim.solve({ ...state }), id);

/** Okuma tablosunun, satır başlığı tam olarak `name` olan satırındaki hücreler. */
export const readoutCells = (page: Page, name: string): Locator =>
  page
    .locator('.readout tbody tr')
    .filter({ has: page.getByRole('rowheader', { name, exact: true }) })
    .locator('td');

/** Tuvalin CSS boyutundan, çizimin kullandığı yerleşim. */
export async function layoutOf(page: Page): Promise<Layout> {
  const box = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(box.width, box.height);
}
