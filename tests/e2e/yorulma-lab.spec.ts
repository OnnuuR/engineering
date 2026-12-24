import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/fatigue/geometry';
import { LEGEND } from '@/components/sims/fatigue/renderer';
import { readoutRows, summaryText } from '@/components/sims/fatigue/text';
import { fatigueSim, type FatigueParams } from '@/lib/sim/fatigue.sim';
import { symbolText } from '@/lib/symbols';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { YORULMA } from './support/pages/yorulma-ve-s-n-egrisi';
import { applyWideText } from './support/wide-text';

/**
 * Yorulma görünümünün yalnızca tarayıcıda görülen yanları. Fitillerin boyu, eğrinin biçimi ve kilidin çizimi birim
 * testlerindedir (`tests/unit/fatigue-view.test.ts`).
 */
const amplitude = (page: Page) => slider(page, YORULMA);
const material = (page: Page, name: string) => page.getByRole('radio', { name });
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const rowsOf = (state: FatigueParams) => readoutRows(state, fatigueSim.solve({ ...state }), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, YORULMA);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const [name, id, amplitudes] of [['Çelik', 'steel', [390, 315, 302, 280]], ['Alüminyum', 'aluminium', [220, 145, 95]]] as const) {
      await material(page, name).check({ force: true });
      for (const value of amplitudes) {
        const where = `${name} ${value}${spacing ? ', geniş aralık' : ''}`;
        await amplitude(page).fill(String(value));
        const rows = rowsOf({ material: id, amplitude: value });
        await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
        await canvas(page).scrollIntoViewIfNeeded();
        const [stress, life, time] = rows as [string, string, string];
        await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([life.replace(' çevrim', ''), `şimdi, ${stress}: ${time}`, 'ilk, 350 MPa: 54 dk']));
        const { texts, width } = await recordedFrame(page);
        const found: string[] = [];
        texts.forEach((a, i) => {
          for (const b of texts.slice(i + 1)) {
            if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) found.push(`"${a.text}" ile "${b.text}"`);
          }
          if (a.left < -0.5 || a.right > width + 0.5) found.push(`"${a.text}" taşıyor`);
        });
        expect(found, where).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
      }
    }
  }
});

test('iki görev: gösteri sonundan fareyle, açılıştan klavyeyle; malzeme kaydırıcının aralığını değiştirir; özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, YORULMA);
  await expect.poll(() => tableOf(page)).toEqual(rowsOf({ material: 'steel', amplitude: 315 }));

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (to: number) => {
    const target = amplitude(page);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(308);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(290);
  await expect(taskState(page, 0)).toHaveText('✓');
  await material(page, 'Alüminyum').check({ force: true });
  await expect(amplitude(page)).toHaveAttribute('max', '220');
  await expect(amplitude(page)).toHaveValue('220');
  await drag(103);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan. Malzeme değişince genlik yeni aralığın içinde kalır.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, YORULMA);
  await page.locator('.controls').getByRole('button', { name: 'Sıfırla' }).press('Enter');
  await expect(amplitude(page)).toHaveValue('350');
  await material(page, 'Çelik').focus();
  await page.keyboard.press('ArrowRight');
  await expect(material(page, 'Alüminyum')).toBeChecked();
  await amplitude(page).focus();
  await page.keyboard.press('Home');
  await expect(amplitude(page)).toHaveValue('95');
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  const status = page.locator('.view > [role="status"]');
  const says = async (state: FatigueParams) => expect(status).toHaveText(summaryText(state, fatigueSim.solve({ ...state }), false));
  await says({ material: 'aluminium', amplitude: 95 });
  await material(page, 'Alüminyum').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(amplitude(page)).toHaveValue('200');
  await says({ material: 'steel', amplitude: 200 });
  await amplitude(page).fill('279');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await amplitude(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(taskState(page, 0)).toHaveText('✓');
  await says({ material: 'steel', amplitude: 280 });
});

test('kilitli kapıda yalnızca ilk fitil var; kapıdan sonra gösteri sonu durağan karedir: şeritteki fitil üç katından uzun', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(YORULMA.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const axes = ['σ_a (MPa)', '0', '100', '200', '300', '400', '10⁴', '10⁵', '10⁶', '10⁷', '10⁸', '10⁹', 'N (çevrim), logaritmik', '0', '200', '400', '600', 'N (bin çevrim), doğrusal'];
  await expect.poll(() => drawn(page)).toEqual([...axes, 'ilk, 350 MPa: 54 dk', '163 bin']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d|milyon|bitmez/);
  // Fitilin ne olduğunu gövdeden önce çizimin yanındaki satır söyler.
  await expect(page.locator('[data-sim-toolbar] p')).toHaveText('Her genlik bir fitildir: genliği oynat, ucunu iki ölçekte izle.');

  const { width, height } = await sizeOf(page);
  const { strip, plot } = computeLayout(width, height);
  const probe = async (name: string) =>
    (await page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name)).replace('#', '').match(/../g)!.map((hex) => Number.parseInt(hex, 16)) as [number, number, number];
  const [orange, blue, white, grey, red] = [await probe('--c-dynamic'), await probe('--c-static'), await probe('--text'), await probe('--muted'), await probe('--bad')];
  const near = (p: ArrayLike<number>, color: readonly number[]) => p[3]! > 200 && Math.hypot(p[0]! - color[0]!, p[1]! - color[1]!, p[2]! - color[2]!) < 30;
  /** Şeridin bir satırında, eksenin başından kesintisiz giden rengin boyu [px] */
  const run = async (y: number, color: readonly number[]) => {
    const pixels = await readPixels(page, strip.x + 1, y, strip.w, 1);
    const end = pixels.findIndex((p) => !near(p, color));
    return ((end < 0 ? pixels.length : end) / pixels.length) * strip.w;
  };
  /** Diyagramdaki şimdiki fitilin, S-N eğrisinin, akma çizgisinin ve ilk fitilin piksel sayısı */
  const counts = async () => {
    const pixels = await readPixels(page, plot.x + 2, plot.y, plot.w - 2, plot.h - 2);
    return [orange, white, red, blue].map((color) => pixels.filter((p) => near(p, color)).length) as [number, number, number, number];
  };
  expect(await run(strip.now, orange)).toBe(0);
  const locked = await counts();
  expect(locked.slice(0, 3)).toEqual([0, 0, 0]);
  expect(locked[3]).toBeGreaterThan(200);

  await predictOn(page, YORULMA);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(amplitude(page)).toHaveValue('315');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['564 bin', 'şimdi, 315 MPa: 188 dk', 'ilk, 350 MPa: 54 dk', 'σ_D 300 MPa', 'alüminyum']));
  const [first, now] = [await run(strip.first, blue), await run(strip.now, orange)];
  expect(now - first).toBeGreaterThan(150);
  expect(now / first).toBeGreaterThan(3.2);
  for (const drawnPixels of await counts()) expect(drawnPixels).toBeGreaterThan(100);
  const key = await page
    .locator('.legend[data-sim-key] li')
    .evaluateAll((items) => items.map((item) => ({ text: item.textContent ?? '', color: getComputedStyle(item.querySelector('.swatch')!).backgroundColor })));
  const colors = [orange, blue, white, grey, red, orange];
  expect(key.map(({ text, color }) => [squash(text), color])).toEqual(LEGEND.map(({ text }, i) => [symbolText(squash(text)), `rgb(${colors[i]!.join(', ')})`]));
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
});
