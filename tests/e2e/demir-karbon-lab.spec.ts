import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/ironcarbon/geometry';
import { collisions } from '@/components/sims/ironcarbon/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/ironcarbon/text';
import { ironcarbonSim, type IroncarbonParams } from '@/lib/sim/ironcarbon.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { DEMIR_KARBON } from './support/pages/demir-karbon-diyagrami';
import { applyWideText } from './support/wide-text';

/**
 * Demir-karbon görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim
 * testlerindedir (`tests/unit/ironcarbon-view.test.ts`).
 */
const heat = (page: Page) => slider(page, DEMIR_KARBON, 0);
const carbon = (page: Page) => slider(page, DEMIR_KARBON, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const solve = (p: IroncarbonParams) => ironcarbonSim.solve({ ...p });

/** Gösteri sonu; en uzun iki yazı yan yana; küçük üçgenin içinde; dayanak sol uçta; en geniş ağ; tek faz. */
const STATES: ReadonlyArray<IroncarbonParams> = [
  { c: 0.4, t: 700 },
  { c: 1.9, t: 728 },
  { c: 0.18, t: 760 },
  { c: 0.06, t: 726 },
  { c: 2.14, t: 400 },
  { c: 0.76, t: 1000 },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, DEMIR_KARBON);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await heat(page).fill(String(state.t));
      await carbon(page).fill(String(state.c));
      const q = solve(state);
      const rows = readoutRows(state, q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const [region, tie, ferrite, austenite, cementite, before, pearlite] = rows as [string, string, string, string, string, string, string];
      const phases = region.split(' + ');
      const shares: Record<string, string> = { ferrit: ferrite, östenit: austenite, sementit: cementite };
      // Bölge adı, uçlar ve paylar tuvalde de tablonun metniyle yazılır.
      const want = [region, ...(phases.length === 1 ? [`tek faz: ${phases[0]} ${shares[phases[0]!]}`] : [...phases.map((phase) => `${phase} ${shares[phase]}`), ...tie.split(' ve ').map((end) => `${end} C`)])];
      if (pearlite !== '%0,0') want.push(`perlit ${pearlite}`, ...(before === 'yok' ? [] : [`ilk ${before}`]));
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(want));
      const size = await sizeOf(page);
      const { texts } = await recordedFrame(page);
      expect(collisions(computeLayout(size.width, size.height), sceneState(state, q, false), texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: sıcaklık klavyeyle, karbon fareyle ve klavyeyle; özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, DEMIR_KARBON);
  await expect(heat(page)).toHaveValue('700');
  await expect.poll(async () => tableOf(page)).toEqual(['ferrit + sementit', '%0,02 ve %6,70', '%94,3', '%0,0', '%5,7', 'ferrit %48,8', '%51,2']);

  // 727 °C geçilir: perlit yerine östenit. Karbon %0,40'ta kaldıkça ferrit %60'a varmaz.
  await heat(page).focus();
  for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowRight');
  await expect(heat(page)).toHaveValue('750');
  await expect.poll(async () => (await tableOf(page))[0]).toBe('ferrit + östenit');
  await expect(taskState(page, 0)).not.toHaveText('✓');

  await carbon(page).scrollIntoViewIfNeeded();
  const box = (await carbon(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + (value / 2.14) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(0.4), y);
  await page.mouse.down();
  await page.mouse.move(at(0.22), y, { steps: 6 });
  await page.mouse.up();
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  await carbon(page).focus();
  await page.keyboard.press('End');
  await expect(carbon(page)).toHaveValue('2.14');
  await expect(taskState(page, 1)).toHaveText('✓');
  const end = { c: 2.14, t: 750 };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(end, solve(end), false));
});

test('kilitli kapıda nokta, kol, perlit ve değer yok; açılınca gösteri sonu durağan bir karedir ve perlit yapının yarısıdır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(DEMIR_KARBON.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['°C', '1000', '727', '400', '0', '0,76', '2,14', '% C', 'γ', 'α+γ', 'γ+Fe₃C', 'α+Fe₃C', 'mikroyapı (şema)']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  /** Mikroyapı kutusunun ortasında ve tahterevalli şeridinde boyalı piksel oranı */
  const painted = async (x: number, y: number, w: number, h: number) => {
    const pixels = await readPixels(page, x, y, w, h);
    return pixels.filter(([r, g, b]) => Math.max(r!, g!, b!) > 120).length / pixels.length;
  };
  const micro = () => painted(l.micro.x + 4, l.micro.y + 4, l.micro.w - 8, l.micro.h - 8);
  const beam = () => painted(l.beam.x1 + 60, l.beam.y - 1, 100, 2);
  expect([await micro(), await beam()]).toEqual([0, 0]);

  await predictOn(page, DEMIR_KARBON);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(heat(page)).toHaveValue('700');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['ferrit %94,3', 'sementit %5,7', 'ilk ferrit %48,8', 'perlit %51,2', 'alaşım %0,40 C']));
  expect(await micro()).toBeGreaterThan(0.8);
  expect(await beam()).toBeGreaterThan(0.95);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
});
