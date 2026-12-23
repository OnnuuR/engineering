import { expect, test, type Page } from './support/test';
import { atArea, atDegrees, computeLayout, heatArrows, type Layout, type Point } from '@/components/sims/exchanger/geometry';
import { collisions } from '@/components/sims/exchanger/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/exchanger/text';
import { FONT } from '@/components/sims/shared/canvas';
import { COMPACT_STAGE_BELOW } from '@/components/sims/stage';
import { exchangerOf, exchangerSim, type ExchangerParams } from '@/lib/sim/exchanger.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { ISI_DEGISTIRICI } from './support/pages/isi-degistiriciler-lmtd-ve-ntu';
import { applyWideText } from './support/wide-text';

/**
 * İki akış düzeninin görünümünde yalnızca tarayıcıda görülen yanlar. Yerleşimin ve çizimin gerçekleri bütün ızgarada
 * birim testlerindedir (`tests/unit/exchanger-view.test.ts`).
 */
const area = (page: Page) => slider(page, ISI_DEGISTIRICI);
const cold = (page: Page) => slider(page, ISI_DEGISTIRICI, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const solve = (state: ExchangerParams) => exchangerSim.solve({ ...state });

/** Tuvaldeki yerleşim: ürün yazının genişliğini tuvalin kendisine sorar, test de öyle. */
async function layoutOn(page: Page): Promise<Layout> {
  const { width, height, label } = await canvas(page).evaluate(
    (el, { font, compactBelow }) => {
      const ctx = (el as HTMLCanvasElement).getContext('2d')!;
      ctx.save();
      ctx.font = `700 ${el.clientWidth < compactBelow ? 12 : 13}px ${font}`;
      const { width: label } = ctx.measureText('88,8\u202f°C');
      ctx.restore();
      return { width: el.clientWidth, height: el.clientHeight, label };
    },
    { font: FONT, compactBelow: COMPACT_STAGE_BELOW },
  );
  return computeLayout(width, height, label);
}

/** Gösteri sonu; en dik ve en kısa şeritler; huninin kapandığı, ters akışta soğuk çıkışın girişe dayandığı uç; bol su. */
const STATES: ReadonlyArray<ExchangerParams> = [{ area: 1.2, cold: 0.1 }, { area: 0.2, cold: 0.05 }, { area: 1.6, cold: 0.05 }, { area: 1.6, cold: 0.2 }];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: iki düzenin yazıları çakışmaz, şeritlere binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, ISI_DEGISTIRICI);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await area(page).fill(String(state.area));
      await cold(page).fill(String(state.cold));
      const q = solve(state);
      const cells = readoutRows(q, false).flatMap((row) => row.values.map(squash));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(cells);
      await canvas(page).scrollIntoViewIfNeeded();
      const [heatPar, heatCtr, ...outlets] = cells.slice(0, 6);
      await expect.poll(async () => (await drawn(page)).join('|'), { message: where }).toContain(heatCtr!);
      const texts = await drawn(page);
      expect(texts, where).toEqual(expect.arrayContaining(outlets));
      for (const heat of [heatPar!, heatCtr!]) expect(texts.some((text) => text.startsWith(heat)), `${where} ${heat}`).toBe(true);
      const l = await layoutOn(page);
      const { texts: boxes } = await recordedFrame(page);
      expect(collisions(l, sceneState(state, q, false), boxes.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: debi fareyle artar, klavyeyle azalır; alan özeti ve tabloyu değiştirir', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, ISI_DEGISTIRICI);
  await expect.poll(async () => tableOf(page)).toEqual(['12,5 kW', '18,6 kW', '50,1 °C', '35,5 °C', '49,9 °C', '64,5 °C', '10,4 °C', '15,5 °C', '0,50', '0,74', '2,87']);
  // Sütunlar kendi düzeninin adını taşır; tuvalin adı kapı açılınca kilitli metinden çıkar.
  expect((await page.locator('.readout thead th').allTextContents()).map(squash)).toEqual(['Büyüklük', 'Aynı yönlü', 'Ters akış']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Ters akışta soğuk su, sıcak suyun çıkış sıcaklığından 29,0\s°C daha sıcak çıkıyor\./);

  await cold(page).scrollIntoViewIfNeeded();
  const box = (await cold(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value - 0.05) / 0.15) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(0.1), y);
  await page.mouse.down();
  await page.mouse.move(at(0.17), y, { steps: 6 });
  await page.mouse.up();
  expect(Math.abs(Number(await cold(page).inputValue()) - 0.17)).toBeLessThanOrEqual(0.0101);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  await cold(page).focus();
  await page.keyboard.press('Home');
  await expect(cold(page)).toHaveValue('0.05');
  await expect.poll(async () => (await tableOf(page)).slice(4, 6)).toEqual(['60,0 °C', '78,3 °C']);
  await expect(taskState(page, 1)).toHaveText('✓');

  await area(page).focus();
  await page.keyboard.press('End');
  await expect(area(page)).toHaveValue('1.6');
  const end = solve({ area: 1.6, cold: 0.05 });
  await expect.poll(async () => tableOf(page)).toEqual(readoutRows(end, false).flatMap((row) => row.values.map(squash)));
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(end, false));
});

test('kilitli kapıda şerit, ısı ve çıkış sıcaklığı yok; gösteri sonu durağan bir karedir, renkler açıklamadakidir', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(ISI_DEGISTIRICI.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const panel = (name: string) => [name, '80 °C', '20 °C', '40', '60', 'sıcak', 'soğuk', 'alan 0,4 m²'];
  await expect.poll(() => drawn(page)).toEqual([...panel('Aynı yönlü akış'), ...panel('Ters akış')]);
  expect(await tableOf(page)).toEqual([...Array<string>(10).fill('—'), '0,96']);
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /çıkıyor|kW/);

  const l = await layoutOn(page);
  const state: ExchangerParams = { area: 1.2, cold: 0.1 };
  const x = exchangerOf(state);
  const colorOf = async (name: string, property: 'backgroundColor' | 'borderTopColor' = 'backgroundColor'): Promise<number[]> =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el, key) => getComputedStyle(el)[key as 'backgroundColor'], property)).match(/\d+/g)!.slice(0, 3).map(Number);
  /** (px, py) çevresindeki küçük kutuda, verilen renge yakın piksel sayısı */
  const count = async ([px, py]: Point, color: readonly number[], w = 4, h = 4) =>
    (await readPixels(page, Math.round(px - w / 2), Math.round(py - h / 2), w, h)).filter((pixel) => color.every((part, i) => Math.abs(part - pixel[i]!) < 40)).length;
  // Ters akışın ortası (0,6 m²): iki şerit arasında 15,5 °C vardır. Sıcak su burada 57,8, soğuk su 42,2 °C'dedir.
  const middle = (degrees: number): Point => [atArea(l, 'counter', 0.6), atDegrees(l, 'counter', degrees)];
  const [, down] = heatArrows(l, 'counter', x)[2]!;
  const paint = async () => ({
    hot: await count(middle(80 - 44.5 / 2), await colorOf('hot')),
    cold: await count(middle(64.5 - 44.5 / 2), await colorOf('cold')),
    // Isı okunun ucu soğuk şeridin hemen üstündedir.
    arrow: await count([down[0], down[1] - 5], await colorOf('arrow'), 4, 4),
    line: await count([atArea(l, 'counter', 0.2), atDegrees(l, 'counter', 35.5)], await colorOf('line', 'borderTopColor'), 18, 4),
  });
  expect(await paint()).toEqual({ hot: 0, cold: 0, arrow: 0, line: 0 });

  await predictOn(page, ISI_DEGISTIRICI);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(area(page)).toHaveValue('1.2');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['12,5 kW geçiyor', '50,1 °C', '49,9 °C', '18,6 kW geçiyor', '64,5 °C', '35,5 °C']));
  for (const [name, pixels] of Object.entries(await paint())) expect(pixels, name).toBeGreaterThan(3);
  const digest = () => digestPixels(page, 0, 0, l.width, l.height);
  const still = await digest();
  await page.clock.runFor(2000);
  expect(await digest()).toBe(still);
});
