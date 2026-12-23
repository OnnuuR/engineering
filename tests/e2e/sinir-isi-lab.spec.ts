import { expect, test, type Page } from './support/test';
import { computeLayout, pressureY, volumeX } from '@/components/sims/boundarywork/geometry';
import { collisions } from '@/components/sims/boundarywork/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/boundarywork/text';
import { boundaryworkSim, type BoundaryWorkParams } from '@/lib/sim/boundarywork.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { SINIR_ISI } from './support/pages/sinir-isi';
import { applyWideText } from './support/wide-text';

/**
 * Sınır işi görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim
 * testlerindedir (`tests/unit/boundarywork-view.test.ts`).
 */
const share = (page: Page) => slider(page, SINIR_ISI, 0);
const volume = (page: Page) => slider(page, SINIR_ISI, 1);
const pressure = (page: Page) => slider(page, SINIR_ISI, 2);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const LOCKED = ['P', 'V', '0', 'gaz', '1', '2'];

/** Gösteri sonu; en çok iş; en az iş, çiviler en yakın; karonun içinde kırılan yol. */
const STATES: ReadonlyArray<BoundaryWorkParams> = [
  { f: 0, v2: 0.3, p1: 300 },
  { f: 100, v2: 0.3, p1: 600 },
  { f: 0, v2: 0.15, p1: 200 },
  { f: 35, v2: 0.27, p1: 550 },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, yola ve çivilere binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, SINIR_ISI);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await share(page).fill(String(state.f));
      await volume(page).fill(String(state.v2));
      await pressure(page).fill(String(state.p1));
      const q = boundaryworkSim.solve({ ...state });
      const rows = readoutRows(q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const [work, top, iso, , start, end] = rows;
      const [p1, v1] = start!.split(', ');
      const [p2, v2] = end!.split(', ');
      await expect
        .poll(() => drawn(page), { message: where })
        .toEqual(expect.arrayContaining([p1, p2, v1!.slice(0, 4), v2, `bu yolun işi W = ${work}`, `en üst yol ${top}`, `sabit sıcaklık ${iso}`]));
      const size = await sizeOf(page);
      const { texts } = await recordedFrame(page);
      // Çivi numaraları çivinin başındadır; engel denetimi onları kimliklerinden tanır.
      const labels = texts.map((text) => ({ id: text.text === '1' || text.text === '2' ? `nail${text.text}` : `"${text.text}"`, box: text }));
      expect(collisions(computeLayout(size.width, size.height), sceneState(state, q, false), labels), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: basınç ve hacim klavyeyle, pay fareyle; özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, SINIR_ISI);
  await expect(share(page)).toHaveValue('0');
  await expect.poll(async () => (await tableOf(page)).slice(0, 4)).toEqual(['20,0 kJ', '60,0 kJ', '33,0 kJ', '40,0 kJ']);

  // Yüksek başlangıç basıncı tek başına yetmez: önce soğuyan yolun işi 40 kJ'dir.
  await pressure(page).focus();
  await page.keyboard.press('End');
  await expect(pressure(page)).toHaveValue('600');
  await expect.poll(async () => (await tableOf(page)).slice(0, 2)).toEqual(['40,0 kJ', '120,0 kJ']);
  await expect(taskState(page, 1)).not.toHaveText('✓');

  await volume(page).focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft');
  await expect(volume(page)).toHaveValue('0.2');
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(taskState(page, 0)).not.toHaveText('✓');

  await share(page).scrollIntoViewIfNeeded();
  const box = (await share(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + (value / 100) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(0), y);
  await page.mouse.down();
  await page.mouse.move(at(100) + 4, y, { steps: 6 });
  await page.mouse.up();
  await expect(share(page)).toHaveValue('100');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(boundaryworkSim.solve({ f: 100, v2: 0.2, p1: 600 }), false));
});

test('kilitli kapıda yol, karo ve değer yok; açılınca gösteri sonu durağan bir karedir: iki karo dolu, üstleri boş', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(SINIR_ISI.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(LOCKED);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  /** Karonun ortasında (yazının dışında) yeşil baskın mı? */
  const green = async (v: number, p: number) => {
    const [r, g, b] = (await readPixels(page, volumeX(l, v), pressureY(l, p), 1, 1))[0]!;
    return g > r + 40 && g > b + 25;
  };
  const cells = async () => {
    const found: boolean[] = [];
    for (const p of [20, 160, 260]) for (const v of [0.12, 0.27]) found.push(await green(v, p));
    return found;
  };
  expect(await cells()).toEqual([false, false, false, false, false, false]);

  await predictOn(page, SINIR_ISI);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(share(page)).toHaveValue('0');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['10 kJ', 'bu yolun işi W = 20,0 kJ', 'en üst yol 60,0 kJ']));
  expect(await cells()).toEqual([true, true, false, false, false, false]);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);

  // Üst yol: aynı iki çivi, altı karo.
  await share(page).fill('100');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['bu yolun işi W = 60,0 kJ', '300 kPa', '100 kPa']));
  expect(await cells()).toEqual([true, true, true, true, true, true]);
});
