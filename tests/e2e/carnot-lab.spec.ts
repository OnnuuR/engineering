import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/carnot/geometry';
import { collisions } from '@/components/sims/carnot/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/carnot/text';
import { carnotSim, type CarnotParams } from '@/lib/sim/carnot.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { CARNOT } from './support/pages/carnot-cevrimi';
import { written } from './support/symbols';
import { applyWideText } from './support/wide-text';

/**
 * Carnot görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim
 * testlerindedir (`tests/unit/carnot-view.test.ts`).
 */
const cold = (page: Page) => slider(page, CARNOT, 0);
const hot = (page: Page) => slider(page, CARNOT, 1);
const heat = (page: Page) => slider(page, CARNOT, 2);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

/** Gösteri sonu; en alçak iş alanı; en dar dikdörtgen, en alçak şerit; en dar, en yüksek. */
const STATES: ReadonlyArray<CarnotParams> = [
  { th: 600, tl: 300, qh: 1000 },
  { th: 550, tl: 450, qh: 1200 },
  { th: 1000, tl: 200, qh: 600 },
  { th: 1000, tl: 450, qh: 600 },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, çizgilere ve çubuklara binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, CARNOT);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await cold(page).fill(String(state.tl));
      await hot(page).fill(String(state.th));
      await heat(page).fill(String(state.qh));
      const q = carnotSim.solve({ ...state });
      const rows = readoutRows(q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const [efficiency, w, ql, qh] = rows;
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`η_C = ${efficiency}`, `W ${w}`, `Q_L ${ql}`, `Q_H ${qh}`, `ΔS = ${rows.at(-1)}`, 'Q_H girer']));
      const size = await sizeOf(page);
      const { texts } = await recordedFrame(page);
      const layout = computeLayout(size.width, size.height);
      expect(collisions(layout, sceneState(state, q, 0, false, layout.compact), texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: ısı ve soğuk kaynak klavyeyle, sıcak kaynak fareyle; özet izler, hazır ayar düz okunur', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, CARNOT);
  await expect(cold(page)).toHaveValue('300');
  await expect.poll(async () => (await tableOf(page)).slice(0, 4)).toEqual(['%50', '500 kJ', '500 kJ', '1000 kJ']);

  // Hazır ayarın açıklaması işaretleme taşıyamaz (fare ipucu, ekran okuyucu): alt simge düz yazılır, alt çizgisi okunmaz.
  const plant = page.getByRole('button', { name: 'Buhar santrali', exact: true });
  const planted = /^TH\s=\s830\sK,\sTL\s=\s300\sK: Carnot verimi %64/;
  await expect(plant).toHaveAttribute('title', planted);
  await expect(plant).toHaveAccessibleDescription(planted);

  // Isı 800 kJ'ye iner: verim aynı kalır, iş azalır, görev bitmez.
  await heat(page).focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft');
  await expect(heat(page)).toHaveValue('800');
  await expect.poll(async () => (await tableOf(page)).slice(0, 3)).toEqual(['%50', '400 kJ', '400 kJ']);
  await expect(taskState(page, 0)).not.toHaveText('✓');

  await hot(page).scrollIntoViewIfNeeded();
  const box = (await hot(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value - 550) / 450) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(600), y);
  await page.mouse.down();
  await page.mouse.move(at(880), y, { steps: 6 });
  await page.mouse.up();
  const th = Number(await hot(page).inputValue());
  expect(Math.abs(th - 880)).toBeLessThanOrEqual(30);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  await cold(page).focus();
  await page.keyboard.press('Home');
  await expect(cold(page)).toHaveValue('200');
  await expect(taskState(page, 1)).toHaveText('✓');
  // Başarı cümlesi ancak görev bitince görünür; erişilebilirlik yürüyüşü görev bitirmez, cümlenin alt simgesi burada sınanır.
  expect((await written(page.locator('.challenges li').nth(1).locator('.success')))[0]).toContain('T_L');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(carnotSim.solve({ th, tl: 200, qh: 800 }), false));
});

test('kilitli kapıda dikdörtgen ve değer yok; hareket azaltılmışken gösteri sonu durağandır, açıkken çevrim ilerler ve durdurulur', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(CARNOT.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['T', '0', 'S', 'sıcak kaynak']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  const below = async () => readPixels(page, l.plot.x + 4, l.plot.y, l.plot.w - 4, l.plot.h - 4);
  const painted = ([r, g, b]: readonly number[]) => Math.max(r!, g!, b!) > 80;
  expect((await below()).filter(painted)).toEqual([]);

  await predictOn(page, CARNOT);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(cold(page)).toHaveValue('300');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['600 K', '300 K', 'W', 'Q_L', 'η_C = %50']));
  expect((await below()).filter(painted).length).toBeGreaterThan(1000);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(() => drawn(page), { timeout: 10_000 }).toContain('2 → 3');
  await page.getByRole('button', { name: 'Hareketi durdur' }).click();
  await expect(page.getByRole('button', { name: 'Hareketi oynat' })).toBeVisible();
  await page.waitForTimeout(100);
  const paused = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(paused);
});
