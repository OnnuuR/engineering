import { expect, test, type Page } from './support/test';
import { computeLayout, depthY, stressX } from '@/components/sims/flexure/geometry';
import { collisions } from '@/components/sims/flexure/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/flexure/text';
import { flexureSim, type FlexureParams } from '@/lib/sim/flexure.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { EGILME } from './support/pages/egilme-gerilmesi-ve-tarafsiz-eksen';
import { applyWideText } from './support/wide-text';

/**
 * Eğilme görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim
 * testlerindedir (`tests/unit/flexure-view.test.ts`).
 */
const height = (page: Page) => slider(page, EGILME, 0);
const thickness = (page: Page) => slider(page, EGILME, 1);
const moment = (page: Page) => slider(page, EGILME, 2);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const solve = (p: FlexureParams) => flexureSim.solve({ ...p });

/** Gösteri sonu; en uzun kanat; en ince kesit; c'nin çekme yazısına en çok yaklaştığı kesit; T kesit; en küçük gerilme; momentsiz. */
const STATES: ReadonlyArray<FlexureParams> = [
  { h: 10, b: 10, moment: 1000 },
  { h: 11, b: 10, moment: 1000 },
  { h: 0, b: 10, moment: 1000 },
  { h: 4, b: 100, moment: 1000 },
  { h: 100, b: 10, moment: 1000 },
  { h: 100, b: 100, moment: 50 },
  { h: 25, b: 30, moment: 0 },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, EGILME);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await height(page).fill(String(state.h));
      await thickness(page).fill(String(state.b));
      await moment(page).fill(String(state.moment));
      const q = solve(state);
      const rows = readoutRows(q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      // İki yüzün gerilmesi tuvalde de tablonun ilk iki satırının metniyle yazılır.
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`M = ${state.moment} N·m`, `çekme ${rows[0]}`, `basma ${rows[1]}`, 'c']));
      const size = await sizeOf(page);
      const { texts } = await recordedFrame(page);
      expect(collisions(computeLayout(size.width, size.height), sceneState(state, q, false), texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      if (!spacing) expect(texts.map(({ text }) => text), where).toContain('tarafsız eksen');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: gövdenin yüksekliği fareyle, kalınlığı klavyeyle; özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, EGILME);
  await expect(height(page)).toHaveValue('10');
  await expect.poll(async () => tableOf(page)).toEqual(['216,9 MPa', '120,5 MPa', '10,7 mm', '4,3 mm', '19,3 mm', '88.929 mm⁴', '4611 mm³', '2100 mm²']);

  await height(page).scrollIntoViewIfNeeded();
  const box = (await height(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + (value / 100) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(10), y);
  await page.mouse.down();
  await page.mouse.move(at(68), y, { steps: 6 });
  await page.mouse.up();
  const reached = Number(await height(page).inputValue());
  expect(Math.abs(reached - 68)).toBeLessThanOrEqual(3);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  await thickness(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(thickness(page)).toHaveValue('20');
  await expect(taskState(page, 1)).toHaveText('✓');
  await moment(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(moment(page)).toHaveValue('950');
  const end = { h: reached, b: 20, moment: 950 };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(end, solve(end), false));
});

test('kilitli kapıda kanat, c ve değer yok; açılınca gösteri sonu durağan bir karedir ve turuncu kanat levhanın işaretini aşar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(EGILME.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['yandan', 'M = 1000 N·m', 'kesit', 'tarafsız eksen']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  const size = await sizeOf(page);
  const l = computeLayout(size.width, size.height);
  const orange = ([r, g, b]: readonly number[]) => r! > 200 && g! > 110 && g! < 190 && b! < 120;
  /** Kesitin ve kelebeğin bölgesinde turuncu; 30 mm derinlikte, 150 ile 210 MPa arasında */
  const lower = () => readPixels(page, 0, l.section.top - 20, size.width, size.height - l.section.top + 20);
  const beyond = async () => (await readPixels(page, stressX(l, 156), depthY(l, 30) - 1, 50 * l.wing.p, 2)).filter(orange).length;
  expect((await lower()).filter(orange)).toEqual([]);

  await predictOn(page, EGILME);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(height(page)).toHaveValue('10');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['basma 120,5 MPa', 'çekme 216,9 MPa', 'orta', 'c']));
  expect(await beyond()).toBeGreaterThan(40);
  // Telefonda gösteri kanadı 40 piksel uzatır.
  expect(stressX(l, 216.87) - stressX(l, 150)).toBeGreaterThan(39.5);
  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
});
