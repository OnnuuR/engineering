import { expect, test, type Page } from './support/test';
import { atM, atV, atX, computeLayout } from '@/components/sims/beam/geometry';
import { collisions } from '@/components/sims/beam/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/beam/text';
import { beamSim, type BeamParams } from '@/lib/sim/beam.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { KIRIS, pickLoad, pointPlace } from './support/pages/kesme-ve-moment-diyagramlari';
import { applyWideText } from './support/wide-text';

/**
 * Kiriş görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri bütün yük durumlarında
 * birim testlerindedir (`tests/unit/beam-view.test.ts`).
 */
const cut = (page: Page) => slider(page, KIRIS);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const LOAD_NAME = { spread: 'Yayılı', point: 'Tekil', both: 'İkisi' } as const;

/** Gösteri sonu; kesim iki yükün altında (iki değerli V, en uzun yazı); en büyük M ve en uzun oklar; mesnet dibi. */
const STATES: ReadonlyArray<BeamParams> = [
  { load: 'spread', a: 2, x: 6 },
  { load: 'both', a: 1, x: 1 },
  { load: 'both', a: 5, x: 5 },
  { load: 'both', a: 3, x: 3 },
  { load: 'point', a: 1, x: 0.4 },
];

test('kiriş 320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, çizgilere binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, KIRIS);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await pickLoad(page, LOAD_NAME[state.load]);
      // Yalnızca yayılı yük varken tekil yükün kaydırıcısı yoktur.
      if (state.load === 'spread') await expect(pointPlace(page)).toHaveCount(0);
      else await pointPlace(page).fill(String(state.a));
      await cut(page).fill(String(state.x));
      const q = beamSim.solve({ ...state });
      const rows = readoutRows(q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const [v, , m, , left, right] = rows;
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`V = ${v}`, `M = ${m}`, left, right]));
      const size = await sizeOf(page);
      const l = computeLayout(size.width, size.height);
      const { texts } = await recordedFrame(page);
      expect(collisions(l, sceneState(state, q, false, l.compact), texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('kiriş: iki görev gösteri sonundan tamamlanır, kesim fareyle ve klavyeyle; ekran okuyucu özeti izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, KIRIS);
  await expect(pointPlace(page)).toHaveCount(0);
  await expect.poll(async () => tableOf(page)).toEqual(['−6,0 kN', '0,0 kN·m', '0,0 kN·m', '9,0 kN·m', '6,0 kN', '6,0 kN']);

  // Yük ok tuşlarıyla seçilir; tekil yükün kaydırıcısı o zaman gelir.
  await page.getByRole('radio', { name: 'Yayılı', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'İkisi', exact: true })).toBeChecked();
  await expect(pointPlace(page)).toHaveValue('2');
  await expect(taskState(page, 0)).not.toHaveText('✓');

  await cut(page).scrollIntoViewIfNeeded();
  const box = (await cut(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + (value / 6) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(6), y);
  await page.mouse.down();
  await page.mouse.move(at(2.6), y, { steps: 6 });
  await page.mouse.up();
  expect(Math.abs(Number(await cut(page).inputValue()) - 2.6)).toBeLessThanOrEqual(0.3);
  await expect(taskState(page, 0)).toHaveText('✓');

  // Yük sol mesnede yaklaşınca tepe onun altından ayrılır (2 m); kesim oraya klavyeyle götürülür.
  await cut(page).fill('3');
  await pointPlace(page).focus();
  await page.keyboard.press('Home');
  await expect.poll(async () => (await tableOf(page)).slice(2, 4)).toEqual(['15,0 kN·m', '16,0 kN·m']);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await cut(page).focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft');
  await expect(cut(page)).toHaveValue('2');
  await expect.poll(async () => (await tableOf(page)).slice(0, 4)).toEqual(['0,0 kN', '16,0 kN·m', '16,0 kN·m', '16,0 kN·m']);
  await expect(taskState(page, 1)).toHaveText('✓');
  const state: BeamParams = { load: 'both', a: 1, x: 2 };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(state, beamSim.solve({ ...state }), false));
});

test('kiriş: kilitli kapıda kesim, boya ve M yok; gösteri sonu durağan bir karedir, tepe boyanın renk değiştirdiği yerdedir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(KIRIS.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['w = 2 kN/m', 'A', 'B', '6,0 kN', '6,0 kN', 'V (kN)', 'M = ?', '12', '6', '0', '−6', '−12', '0', '1', '2', '3', '4', '5', '6 m']);
  expect(await tableOf(page)).toEqual(['6,0 kN', '—', '—', '—', '6,0 kN', '6,0 kN']);
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /kN·m|en büyük|tepe/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  type Pixel = readonly number[];
  // Boya yarı saydamdır (alfa 115).
  const blue: (p: Pixel) => boolean = ([r, , b, a]) => a! > 100 && b! > r! + 60;
  const pink: (p: Pixel) => boolean = ([r, g, , a]) => a! > 100 && r! > g! + 40;
  /** `x` metrenin çevresinde, `y` pikselinin çevresindeki 6 × 6'lık karede ölçüte uyan piksel sayısı */
  const count = async (x: number, y: number, fits: (p: Pixel) => boolean) => (await readPixels(page, Math.round(atX(l, x)) - 3, Math.round(y) - 3, 6, 6)).filter(fits).length;
  /** Tepenin iki yanında M eğrisi (2,5 ve 3,5 m'de 8,75 kN·m) ve boyanın iki bölümü */
  const paint = async () => Promise.all([
    count(1, atV(l, 2), blue), count(5, atV(l, -2), pink), count(2.5, atM(l, 8.75), blue), count(3.5, atM(l, 8.75), pink),
  ]);
  expect(await paint()).toEqual([0, 0, 0, 0]);

  await predictOn(page, KIRIS);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(cut(page)).toHaveValue('6');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['V = −6,0 kN', 'M = 0,0 kN·m', '+', '−', '9', '18', '27']));
  for (const pixels of await paint()) expect(pixels).toBeGreaterThan(8);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
});
