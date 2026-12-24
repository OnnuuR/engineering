import { expect, test, type Page } from './support/test';
import { computeLayout, place } from '@/components/sims/boiling/geometry';
import { collisions } from '@/components/sims/boiling/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/boiling/text';
import { LEIDENFROST, PEAK, Q_MAX, Q_MIN } from '@/lib/physics/boiling';
import { boilingSim, type BoilingParams } from '@/lib/sim/boiling.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { BOILING } from './support/pages/kaynama-egrisi';
import { applyWideText } from './support/wide-text';

/**
 * Kaynama görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim
 * testlerindedir (`tests/unit/boiling-view.test.ts`).
 */
const excess = (page: Page) => slider(page, BOILING);
const power = (page: Page) => page.getByRole('slider', { name: /Isıtıcının verdiği akı/ });
const mode = (page: Page, name: string) => page.getByRole('radio', { name });
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, eğriye ve noktaya binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, BOILING);
  const check = async (state: BoilingParams, where: string) => {
    const q = boilingSim.solve({ ...state });
    const rows = readoutRows(state, q, false).map((row) => squash(row.value));
    await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
    await canvas(page).scrollIntoViewIfNeeded();
    const [regime, flux, surface] = rows;
    await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([regime, `q ${flux}`, `yüzey ${surface}`, 'kritik ısı akısı', 'Leidenfrost']));
    const size = await sizeOf(page);
    const { texts } = await recordedFrame(page);
    expect(collisions(computeLayout(size.width, size.height), sceneState(state, q, false), texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
  };
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    const suffix = spacing ? ', geniş aralık' : '';
    await mode(page, 'Yüzeyin sıcaklığını').check({ force: true });
    for (const dt of [1, 20, 77, 200]) {
      await excess(page).fill(String(dt));
      await check({ mode: 'sicaklik', dt, q: 100, film: false }, `ΔT_e ${dt}${suffix}`);
    }
    await mode(page, 'Isıtıcının gücünü').check({ force: true });
    for (const [q, film] of [[100, false], [1500, true], [300, true]] as const) {
      await power(page).fill(String(q));
      await check({ mode: 'guc', dt: 200, q, film }, `q ${q}${suffix}`);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: sıcaklık fareyle, güç klavyeyle; her kipte tek kaydırıcı; özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, BOILING);
  await expect(power(page)).toHaveCount(0);
  await expect.poll(async () => (await tableOf(page)).slice(0, 3)).toEqual(['film kaynaması', '43 kW/m²', '300 °C']);

  await excess(page).scrollIntoViewIfNeeded();
  const box = (await excess(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value - 1) / 249) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(200), y);
  await page.mouse.down();
  await page.mouse.move(at(21), y, { steps: 6 });
  await page.mouse.up();
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Güç kipi: tepeyi aşmadan önce 300 kW/m² soğuk yüzeydedir; aşınca aynı akı film kolundadır.
  await mode(page, 'Yüzeyin sıcaklığını').focus();
  await page.keyboard.press('ArrowRight');
  await expect(mode(page, 'Isıtıcının gücünü')).toBeChecked();
  await expect(excess(page)).toHaveCount(0);
  await expect(power(page)).toHaveValue('100');
  await power(page).fill('300');
  await expect.poll(async () => (await tableOf(page)).slice(0, 3)).toEqual(['çekirdekli kaynama', '300 kW/m²', '113 °C']);
  await power(page).focus();
  await page.keyboard.press('End');
  await expect(page.locator('.alerts .alert')).toContainText('Yanma');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await power(page).fill('310');
  await power(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await tableOf(page)).slice(0, 3)).toEqual(['film kaynaması', '300 kW/m²', '1066 °C']);
  await expect(page.locator('.alerts .alert')).toHaveCount(0);
  await expect(taskState(page, 1)).toHaveText('✓');
  const state: BoilingParams = { mode: 'guc', dt: 21, q: 300, film: true };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(state, boilingSim.solve({ ...state }), false));
});

test('kilitli kapıda eğri, kabarcık ve değer yok; açılınca gösteri sonu durağan bir karedir, yüzeyi film örter', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(BOILING.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['su 100 °C', '1', '10', '100', '1000', '1', '10', '100', '1000', 'q (kW/m²)', 'ΔT_e (°C)']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d|film|buhar/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  /** Yüzeyin hemen üstündeki satırda ve eğrinin iki ucunda açık renkli pikseller */
  const light = async (x: number, y: number, w: number, h: number) => (await readPixels(page, x, y, w, h)).filter(([r, g, b]) => Math.min(r!, g!, b!) > 130).length;
  const film = () => light(l.water.x + 2, l.slab.y - 4, l.water.w - 4, 1);
  const curve = async () => {
    const ends = [place(l, PEAK * 0.8, (Q_MAX / 1000) * 0.512), place(l, LEIDENFROST * 1.02, Q_MIN / 1000)];
    return Promise.all(ends.map(([x, y]) => light(Math.round(x) - 5, Math.round(y) - 5, 10, 10)));
  };
  expect([await film(), ...(await curve())]).toEqual([0, 0, 0]);

  await predictOn(page, BOILING);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(excess(page)).toHaveValue('200');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['film kaynaması', 'yüzey 300 °C', 'q 43 kW/m²', 'Leidenfrost']));
  expect(await film()).toBeGreaterThan((l.water.w - 4) * 0.98);
  for (const count of await curve()) expect(count).toBeGreaterThan(8);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
});
