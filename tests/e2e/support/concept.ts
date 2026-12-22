import type { Locator, Page } from '@playwright/test';
import {
  BERNOULLI,
  demoFinishedOn,
  expectBenchOnOneScreenOf,
  finishQuizOf,
  markBuildTimeValuesOf,
  openGateAfterDemoOf,
  openGateOf,
  predictOn,
  slider,
} from './concepts';

/**
 * Bernoulli sayfasına bağlanmış yardımcılar. Ortak adaları (laboratuvar, quiz, tekrar) bu sayfa
 * üzerinden sınayan spec dosyaları sayfayı adıyla anmaz; buradaki adları kullanır. Sayfaya özgü
 * bilgi `support/pages/bernoulli-denklemi.ts` içindeki `BERNOULLI` fikstüründedir: sayfa değişince orası güncellenir.
 */
export {
  activate,
  expectTaskShown,
  islandsSettled,
  live,
  quizItem,
  quizOf,
  seedStorage,
  stickyBottom,
  STORAGE_KEY,
  submit,
} from './concepts';
export { canvas, type Rgba } from './canvas';
export { canvasOnScreen, layoutOf, pixels, pressHandle, stationX } from './venturi';

export const CONCEPT = BERNOULLI.url;
export const CONCEPT_ID = BERNOULLI.id;

export const throatSlider = (page: Page): Locator => slider(page, BERNOULLI, 0);
export const speedSlider = (page: Page): Locator => slider(page, BERNOULLI, 1);

export const predict = (page: Page, answer?: string): Promise<void> => predictOn(page, BERNOULLI, answer);
export const openGate = (page: Page, answer?: string): Promise<void> => openGateOf(page, BERNOULLI, answer);
export const openGateAfterDemo = (page: Page): Promise<void> => openGateAfterDemoOf(page, BERNOULLI);
export const demoFinished = (page: Page): Promise<void> => demoFinishedOn(page, BERNOULLI);
export const finishQuiz = (page: Page): Promise<void> => finishQuizOf(page, BERNOULLI);
export const markBuildTimeValues = (page: Page): Promise<void> => markBuildTimeValuesOf(page, BERNOULLI);
export const expectBenchOnOneScreen = (page: Page, beside?: Locator): Promise<void> =>
  expectBenchOnOneScreenOf(page, BERNOULLI, beside);
