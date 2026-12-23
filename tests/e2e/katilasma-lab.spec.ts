import { expect, test, type Page } from './support/test';
import { castingOf, computeLayout, hollowsOf, liquidOf, minuteX, type Layout } from '@/components/sims/casting/geometry';
import { collisions, type SceneState } from '@/components/sims/casting/labels';
import { LEGEND } from '@/components/sims/casting/renderer';
import { pairRows, sceneState, singleRows, summaryText } from '@/components/sims/casting/text';
import { castingSim, type CastingParams } from '@/lib/sim/casting.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Rgba } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { KATILASMA, cavityCell, riserSize, thickness } from './support/pages/katilasma-chvorinov-kurali';
import { applyWideText } from './support/wide-text';

/**
 * Döküm görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri bütün durumlarda birim
 * testlerindedir (`tests/unit/casting-view.test.ts`).
 */
const elapsed = (page: Page) => slider(page, KATILASMA);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const rowsOf = (p: CastingParams, locked = false) => {
  const q = castingSim.solve({ ...p });
  return [...pairRows(q, locked).flatMap((row) => [row.plate, row.riser]), ...singleRows(q, locked).map((row) => row.value)].map(squash);
};
const sceneOf = (p: CastingParams): SceneState => sceneState(p, castingSim.solve({ ...p }), false);
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const layoutOf = async (page: Page): Promise<Layout> => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};

/** Gösteri sonu; en yüksek ve en geniş döküm; yeri kesin olmayan boşluk; levhadaki boşluk; besleyicisiz levha. */
const STATES: readonly CastingParams[] = [
  { t: 2, d: 8, time: 5.5 },
  { t: 5, d: 12, time: 12 },
  { t: 2, d: 5, time: 2.5 },
  { t: 4, d: 8, time: 6.5 },
  { t: 3, d: 0, time: 1 },
];

test('katılaşma 320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, metale binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, KATILASMA);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await thickness(page).fill(String(state.t));
      await riserSize(page).fill(String(state.d));
      await elapsed(page).fill(String(state.time));
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      // Çubuk başlıkları iki süreyi tablodaki yazımıyla söyler (dar aralıkta modül düşer).
      const [plateTime, riserTime] = rows.slice(6, 8);
      const captions = [`Levha:.* süre ${plateTime}`, state.d === 0 ? 'Besleyici yok' : `Besleyici:.* süre ${riserTime}`];
      for (const caption of captions) await expect.poll(async () => (await drawn(page)).filter((text) => new RegExp(`^${caption}$`, 'u').test(text)), { message: where }).toHaveLength(1);
      const { texts } = await recordedFrame(page);
      expect(collisions(await layoutOf(page), sceneOf(state), texts.map((text) => ({ text: text.text, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('katılaşma: iki görev gösteri sonundan tamamlanır, besleyici fareyle, süre klavyeyle; ekran okuyucu özeti izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, KATILASMA);
  await expect.poll(() => tableOf(page)).toEqual(rowsOf({ t: 2, d: 8, time: 5.5 }));
  await expect(cavityCell(page)).toHaveText('besleyicide');

  // Levha klavyeyle 4 cm'ye çıkar: aynı besleyiciyle boşluk levhaya geçer.
  await thickness(page).focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect(thickness(page)).toHaveValue('4');
  await expect(cavityCell(page)).toHaveText('levhada');
  await expect(taskState(page, 0)).not.toHaveText('✓');

  // Besleyici fareyle büyür: 8,5 cm'de iki süre neredeyse eşittir.
  await riserSize(page).scrollIntoViewIfNeeded();
  const drag = async (from: number, to: number) => {
    const box = (await riserSize(page).boundingBox())!;
    const at = (value: number) => box.x + 8 + (value / 12) * (box.width - 16);
    const y = box.y + box.height / 2;
    await page.mouse.move(at(from), y);
    await page.mouse.down();
    await page.mouse.move(at(to), y, { steps: 6 });
    await page.mouse.up();
  };
  await drag(8, 8.5);
  await expect(riserSize(page)).toHaveValue('8.5');
  await expect(taskState(page, 0)).toHaveText('✓');

  await drag(8.5, 10.5);
  await expect(riserSize(page)).toHaveValue('10.5');
  await expect(cavityCell(page)).toHaveText('besleyicide');
  // Oran yeter, ama besleyicide hâlâ sıvı var: görev bütün metal katılaşınca tamamlanır.
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await elapsed(page).fill('9');
  await elapsed(page).focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
  await expect(elapsed(page)).toHaveValue('9.2');
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(castingSim.solve({ t: 4, d: 10.5, time: 9.2 }), false));
});

test('katılaşma: kilitli kapıda kabuk, boşluk ve çubuk yok; gösteri sonu durağan bir karedir, renkler açıklamadakilerdir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(KATILASMA.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(page.locator('.readout tbody td')).toHaveCount(11);
  expect(await tableOf(page)).toEqual(rowsOf({ t: 2, d: 8, time: 0 }, true));
  expect(await tableOf(page)).toEqual(['800 cm³', '402 cm³', ...Array.from({ length: 9 }, () => '—')]);
  await expect(page.locator('.readout thead')).not.toContainText('Besleyici');
  await expect(canvas(page)).toHaveAttribute('aria-label', /birbirinden ayrı iki döküm/);
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /esleyici|modül|boşluk|dk/);
  const l = await layoutOf(page);
  const swatch = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [liquid, solid, hollow, time] = await Promise.all([swatch('liquid'), swatch('solid'), swatch('hollow'), swatch('time')]);
  /** Verilen noktanın çevresindeki 4 × 4'lük karede renge yakın piksel sayısı */
  const count = async (x: number, y: number, color: readonly number[]) =>
    (await readPixels(page, Math.round(x) - 2, Math.round(y) - 2, 4, 4)).filter((pixel: Rgba) => pixel[3] > 200 && color.every((channel, i) => Math.abs(pixel[i]! - channel) < 26)).length;
  const { plate, riser, neck } = castingOf(l, 2, 8);
  const middle = (box: { left: number; right: number; top: number; bottom: number }) => [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as const;
  // İki parça da köşesine kadar sıvıdır ve aralarında kum vardır; altta çubuk yoktur.
  await expect.poll(() => count(...middle(riser!), liquid)).toBeGreaterThan(12);
  expect(await count(riser!.left + 5, riser!.top + 5, liquid)).toBeGreaterThan(12);
  expect(await count(...middle(plate), liquid)).toBeGreaterThan(12);
  expect(await count(...middle(neck!), liquid)).toBe(0);
  expect(await drawn(page)).toEqual([]);
  expect(await count(l.bars.left + 10, l.bars.riser.top + 5, liquid)).toBe(0);

  await predictOn(page, KATILASMA);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(elapsed(page)).toHaveValue('5.5');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['Besleyici', 'Levha', 'boşluk', 'kesim', 'Besleyici: M = 1,33 cm, süre 5,3 dk']));
  // Boşluk besleyicidedir, levha doludur; çizimin renkleri açıklamadakilerdir.
  const [hole] = hollowsOf(l, sceneOf({ t: 2, d: 8, time: 5.5 }));
  await expect.poll(() => count(hole!.x, hole!.y + hole!.ry / 2, hollow)).toBeGreaterThan(12);
  expect(await count(...middle(plate), solid)).toBeGreaterThan(12);
  expect(await count(riser!.left + 5, riser!.top + 5, solid)).toBeGreaterThan(12);
  expect(await count(minuteX(l, 5.5), l.bars.plate.top + 5, time)).toBeGreaterThan(4);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  // Durağan kare: hareket azaltılmışken gösteri sonu değişmez.
  const digest = () => digestPixels(page, 0, 0, l.width, l.height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
  // Süre geri alınınca aynı besleyicide yine sıvı vardır.
  await elapsed(page).fill('3');
  const pool = liquidOf(l, sceneOf({ t: 2, d: 8, time: 3 })).riser!;
  await expect.poll(() => count(pool.left + 5, pool.top + 5, liquid)).toBeGreaterThan(12);
});
