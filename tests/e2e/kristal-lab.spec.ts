import { expect, test, type Page } from './support/test';
import { computeLayout, sidePlace, topFrame, topPlace, type Pixel } from '@/components/sims/crystal/geometry';
import { collisions } from '@/components/sims/crystal/labels';
import { readoutRows, sceneState, sequenceText, summaryText } from '@/components/sims/crystal/text';
import { openingsIn } from '@/lib/physics/crystal';
import { crystalSim, NAME, type CrystalParams } from '@/lib/sim/crystal.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Rgba } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { KRISTAL, cellToggle, chooseStructure } from './support/pages/kristal-yapilar';
import { applyWideText } from './support/wide-text';

/**
 * Işık masası görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim testlerindedir
 * (`tests/unit/crystal-view.test.ts`).
 */
const layers = (page: Page) => slider(page, KRISTAL);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const solve = (p: CrystalParams) => crystalSim.solve({ ...p });
const rowsOf = (p: CrystalParams) => readoutRows(p, solve(p), false).map((row) => squash(row.value));

async function reach(page: Page, p: CrystalParams): Promise<void> {
  await chooseStructure(page, NAME[p.structure] as 'HMK' | 'YMK' | 'SPH');
  await layers(page).fill(String(p.layers));
  await cellToggle(page).setChecked(p.cell);
}

/** Gösteri sonu; yana yatan en uzun yığın; hücresi en geniş ve en küçük yapı; tek kat; birbirine en yakın kat harfleri. */
const STATES: ReadonlyArray<CrystalParams> = [
  { structure: 'sph', layers: 6, cell: false },
  { structure: 'ymk', layers: 6, cell: true },
  { structure: 'sph', layers: 6, cell: true },
  { structure: 'ymk', layers: 1, cell: false },
  { structure: 'hmk', layers: 6, cell: true },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz; değerler ve kat dizisi tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, KRISTAL);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await reach(page, state);
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rowsOf(state));
      await canvas(page).scrollIntoViewIfNeeded();
      const verdict = state.structure === 'hmk' ? ['sıkı kat yok'] : state.layers < 3 ? [] : [state.structure === 'ymk' ? 'eğik sıra düz' : 'eğik sıra zikzak'];
      const want = ['tepeden', 'yandan', `ışık geçen alan ${rowsOf(state)[2]}`, ...verdict, ...(state.cell ? ['birim hücre'] : [])];
      await expect.poll(async () => (await drawn(page)).filter((text) => !/^[ABC]$/.test(text)).sort(), { message: where }).toEqual(want.sort());
      const { width, height } = await sizeOf(page);
      const l = computeLayout(width, height, state.cell);
      const { texts } = await recordedFrame(page);
      const letters = texts.filter(({ text, right }) => /^[ABC]$/.test(text) && right < l.side.left).filter(({ top }) => top > l.captions.side);
      expect(letters.sort((a, b) => b.top - a.top).map(({ text }) => text).join(''), where).toBe(sequenceText(state));
      expect(collisions(l, sceneState(state, solve(state), false), texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: yapı ve kat sayısı fareyle ve klavyeyle; özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, KRISTAL);
  await expect(layers(page)).toHaveValue('6');
  await expect.poll(async () => tableOf(page)).toEqual(['SPH (ör. magnezyum)', 'ABABAB', '%2,4', '12', '0,74', '1']);

  // YMK altı katta da ışığı keser, ama görev en çok üç kat ister.
  await page.locator('.controls .segment', { hasText: 'YMK' }).click();
  await expect.poll(async () => (await tableOf(page))[2]).toBe('%0,0');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await layers(page).scrollIntoViewIfNeeded();
  const box = (await layers(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value - 1) / 5) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(6), y);
  await page.mouse.down();
  await page.mouse.move(at(3), y, { steps: 6 });
  await page.mouse.up();
  await expect(layers(page)).toHaveValue('3');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Klavye: önce kat sayısı ikiye iner, HMK'ye geçilir, üçüncü kat yeniden konur.
  await layers(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(layers(page)).toHaveValue('2');
  await page.locator('.controls').getByRole('radio', { name: 'YMK', exact: true }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await tableOf(page))[0]).toBe('HMK (ör. demir)');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await layers(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(taskState(page, 1)).toHaveText('✓');
  const end: CrystalParams = { structure: 'hmk', layers: 3, cell: false };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(end, solve(end), false));
});

test('kilitli kapıda üçüncü kat ve değer yok; açılınca gösteri sonu durağandır, ışık noktaları parlar, YMK\'de söner; renkler açıklamadakiler', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(KRISTAL.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(async () => new Set(await drawn(page))).toEqual(new Set(['tepeden', 'yandan', 'A', 'B']));
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height, false);
  const read = async ([x, y]: Pixel): Promise<Rgba> => (await readPixels(page, x, y, 0.5, 0.5))[0]!;
  const side = (structure: CrystalParams['structure'], layer: number): Pixel => {
    const [x, y] = sidePlace(l, structure, layer, 4);
    return [x + l.side.r * 0.35, y + l.side.r * 0.45];
  };
  const zemin = (pixel: Rgba) => Math.max(...pixel.slice(0, 3)) < 60;
  // İkinci kat çizilmiştir, üçüncünün yeri boştur.
  expect([zemin(await read(side('sph', 1))), zemin(await read(side('sph', 2)))]).toEqual([false, true]);

  await predictOn(page, KRISTAL);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(layers(page)).toHaveValue('6');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['ışık geçen alan %2,4', 'eğik sıra zikzak']));
  expect(zemin(await read(side('sph', 5)))).toBe(false);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);

  /** Pencerenin içindeki ışık noktalarının en koyu kanalı: masanın ışığı ile bilyenin rengi arasında açık fark vardır. */
  const spots = openingsIn('sph', 6, topFrame(l)).map((opening) => topPlace(l, opening)).filter(([x, y]) => x > l.top.x + 4 && x < l.top.x + l.top.w - 4 && y > l.top.y + 4 && y < l.top.y + l.top.h - 4);
  const brightness = async () => Promise.all(spots.map(async (spot) => Math.min(...(await read(spot)).slice(0, 3))));
  expect(spots.length).toBeGreaterThan(15);
  expect(Math.min(...(await brightness()))).toBeGreaterThan(190);

  // Yandaki bilyelerin rengi, açıklamadaki örneğin rengidir.
  const swatch = async (name: string) => (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number);
  const same = async (name: string, spot: Pixel) => {
    const [pixel, legend] = [await read(spot), await swatch(name)];
    expect(Math.max(...legend.map((value, i) => Math.abs(value - pixel[i]!))), `${name}: ${pixel.join()} ${legend.join()}`).toBeLessThanOrEqual(3);
  };
  await same('a', side('sph', 2));
  await same('b', side('sph', 1));

  await reach(page, { structure: 'ymk', layers: 3, cell: false });
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['ışık geçen alan %0,0', 'eğik sıra düz']));
  expect(Math.max(...(await brightness()))).toBeLessThan(150);
  await same('c', side('ymk', 2));
});
