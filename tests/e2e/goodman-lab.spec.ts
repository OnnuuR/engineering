import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/goodman/geometry';
import { collisions } from '@/components/sims/goodman/labels';
import { readoutRows, sceneState, summaryText, warning } from '@/components/sims/goodman/text';
import { goodmanSim, type GoodmanParams } from '@/lib/sim/goodman.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { GOODMAN } from './support/pages/goodman-diyagrami';
import { applyWideText } from './support/wide-text';

/**
 * Goodman görünümünün yalnızca tarayıcıda görülen yanları. Tavanın eğimi, figürün yeri ve ışının boyu birim
 * testlerindedir (`tests/unit/goodman-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const solve = (state: GoodmanParams) => goodmanSim.solve({ ...state });
const rowsOf = (state: GoodmanParams) => readoutRows(solve(state), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const END: GoodmanParams = { mean: 250, amplitude: 50, endurance: 200 };

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, çizgilere ve figüre binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, GOODMAN);
  // Gösteri sonu, en yüksek tavan ve en büyük salınım, en sağdaki en büyük ve en küçük zıplama, delinen tavan.
  const states: GoodmanParams[] = [
    END,
    { mean: 0, amplitude: 250, endurance: 300 },
    { mean: 400, amplitude: 250, endurance: 300 },
    { mean: 400, amplitude: 10, endurance: 100 },
    { mean: 200, amplitude: 160, endurance: 200 },
  ];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      for (const [index, id] of (['mean', 'amplitude', 'endurance'] as const).entries()) await slider(page, GOODMAN, index).fill(String(state[id]));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      await canvas(page).scrollIntoViewIfNeeded();
      const [, , , ceiling, fatigue, first] = rowsOf(state);
      const number = ceiling!.replace(' MPa', '');
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`yorulma ${fatigue}`, `akma ${first}`, 'σ_ç']));
      const frame = await recordedFrame(page);
      const texts = frame.texts.map(({ text }) => squash(text));
      expect(texts.some((text) => text === `ortalama ${state.mean} MPa` || text === `ortalama ${state.mean}`), where).toBe(true);
      expect(texts.some((text) => text === `genlik ${state.amplitude} MPa` || text === `genlik ${state.amplitude}`), where).toBe(true);
      // Tavanın yüksekliği sığdığı uzunlukta yazılır; başka bir sayı yazılmaz.
      const heights = texts.filter((text) => /^tavan/.test(text));
      for (const text of heights) expect([`tavan ${number} MPa`, `tavan ${number}`], where).toContain(text);
      if (!spacing) expect(heights.length + texts.filter((text) => text === number).length, where).toBeGreaterThan(0);
      const { width, height } = await sizeOf(page);
      expect(collisions(computeLayout(width, height), sceneState(state, solve(state), false), frame.texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: sığdırma fareyle, akma tuzağı klavyeyle; uyarı ve özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, GOODMAN);
  const [mean, amplitude, endurance] = [0, 1, 2].map((index) => slider(page, GOODMAN, index)) as [ReturnType<typeof slider>, ReturnType<typeof slider>, ReturnType<typeof slider>];
  await expect(page.locator('.alerts')).toHaveCount(0);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: typeof mean, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (n: number) => box.x + 8 + ((n - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // Büyük salınım bu ortalamada tavanı deler; figür sola yürüyünce sığar.
  await drag(amplitude, 130);
  await expect(page.locator('.alerts .alert')).toHaveText(warning(solve({ ...END, amplitude: 130 }), false)!);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(mean, 30);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await expect(page.locator('.alerts')).toHaveCount(0);

  await amplitude.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(amplitude).toHaveValue('60');
  await mean.focus();
  await page.keyboard.press('End');
  await expect(taskState(page, 1)).toHaveText('✓');
  const state: GoodmanParams = { mean: 400, amplitude: 60, endurance: 200 };
  await expect(page.locator('.alerts .alert')).toHaveText(warning(solve(state), false)!);
  const status = page.locator('.view > [role="status"]');
  await expect(status).toHaveText(summaryText(solve(state), false));
  // Dayanma sınırı tavanı yükseltir, akma duvarını oynatmaz: parça yine akar.
  await endurance.focus();
  await page.keyboard.press('End');
  const higher = { ...state, endurance: 300 };
  await expect.poll(() => tableOf(page)).toEqual(rowsOf(higher));
  expect(rowsOf(higher)[5]).toBe(rowsOf(state)[5]);
  await expect(status).toHaveText(summaryText(solve(higher), false));
});

test('kilitli kapıda tavan, duvar, ışın ve değer yok; açılınca gösteri sonu durağan bir karedir, A soluk durur, lejant çizimin renklerindedir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(GOODMAN.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const axes = ['−200', '0', '200', '400', '600', '0', '200', '400', '600', 'gerilme σ (MPa)', 'genlik σ_a (MPa)', 'ortalama σ_m (MPa)', '100', '200', '300'];
  await expect.poll(() => drawn(page)).toEqual(axes);
  const { width, height } = await sizeOf(page);
  const swatch = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  /** Lejanttaki rengin tuvalde (emniyet satırlarının altında) kapladığı piksel sayısı */
  const painted = async (name: string) => {
    const [r, g, b] = await swatch(name);
    const { attic } = computeLayout(width, height);
    const pixels = await readPixels(page, 0, attic.top + 50, width, attic.bottom - attic.top - 50);
    return pixels.filter((p) => Math.hypot(p[0] - r, p[1] - g, p[2] - b) < 30).length;
  };
  expect([await painted('ceiling'), await painted('wall')]).toEqual([0, 0]);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Tavan tahminden sonra çizilir\.$/);
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d|alçal|emniyet/);

  await predictOn(page, GOODMAN);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, GOODMAN)).toHaveValue('250');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['ortalama 250 MPa', 'genlik 50 MPa', 'σ_D 200', 'tavan 117 MPa', 'yorulma 1,50', 'akma 1,33', 'A', 'B']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', /başı tavanı delmiyor\. .* ışın önce akma duvarına çarpıyor\. Soluk figür sorudaki A parçası/);
  for (const name of ['mean', 'amplitude', 'ceiling', 'wall']) expect(await painted(name), name).toBeGreaterThan(40);
  const still = await digestPixels(page, 0, 0, width, height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, width, height)).toBe(still);
});
