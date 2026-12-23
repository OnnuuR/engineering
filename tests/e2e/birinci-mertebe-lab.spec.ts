import { expect, test, type Page } from './support/test';
import { computeLayout, tempY, timeX } from '@/components/sims/firstorder/geometry';
import { LEGEND } from '@/components/sims/firstorder/renderer';
import { readoutRows, summaryText } from '@/components/sims/firstorder/text';
import { firstorderSim, type FirstorderParams } from '@/lib/sim/firstorder.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { FIRSTORDER } from './support/pages/birinci-mertebe-cevap';
import { applyWideText } from './support/wide-text';

/**
 * Birinci mertebe görünümünün yalnızca tarayıcıda görülen yanları. Sarkıtların oranı, bayrağın yeri, teğet ve
 * bütün ızgaradaki çakışmalar birim testlerindedir (`tests/unit/firstorder-view.test.ts`); burada gerçek yazı tipi,
 * iki görev (fare ve klavye) ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const at = (water: number, tau: number, time: number): FirstorderParams => ({ water, tau, time });
const solve = (p: FirstorderParams) => firstorderSim.solve({ ...p });
const expected = (p: FirstorderParams, locked = false) => readoutRows(solve(p), locked).map((row) => squash(row.value));
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, FIRSTORDER);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const p of [at(80, 5, 5), at(90, 12, 60), at(30, 2, 0), at(36, 12, 50)]) {
      const where = `${JSON.stringify(p)}${spacing ? ', geniş aralık' : ''}`;
      for (const [i, value] of [p.water, p.tau, p.time].entries()) await slider(page, FIRSTORDER, i).fill(String(value));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(expected(p));
      await canvas(page).scrollIntoViewIfNeeded();
      const values = [`su ${p.water} °C`, `τ = ${p.tau} s`, `t = ${p.time} s`, expected(p)[0]!, '%63'];
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(values));
      const { texts, width } = await recordedFrame(page);
      const { height } = await sizeOf(page);
      const found: string[] = [];
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) {
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) found.push(`"${a.text}" ile "${b.text}"`);
        }
        if (a.left < -0.5 || a.right > width + 0.5 || a.top < 0 || a.bottom > height) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev: ilki gösteri sonundan fareyle, ikincisi açılıştan klavyeyle; suyu ısıtmak yüzdeyi değiştirmez', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, FIRSTORDER);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, FIRSTORDER, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(1, 11);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(2, 52);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Klavyeyle, açılıştan: önce su, yüzde yerinde kalır; sonra τ ve süre.
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect.poll(() => tableOf(page)).toEqual(expected(at(40, 5, 5)));
  const press = async (index: number, key: string, times: number) => {
    await slider(page, FIRSTORDER, index).focus();
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  await press(0, 'End', 1);
  await expect.poll(() => tableOf(page)).toEqual(expected(at(90, 5, 5)));
  expect((await tableOf(page))[1]).toBe('%63');
  await press(1, 'ArrowLeft', 2);
  await press(2, 'ArrowRight', 3);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await press(2, 'ArrowRight', 1);
  await expect.poll(() => tableOf(page)).toEqual(expected(at(90, 3, 9)));
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solve(at(90, 3, 9)), false));
});

test('kilitli kapıda eğri, sarkıt, bayrak ve değer yok; açılınca gösteri sonu durağan karedir, su soğuyunca bayrak yerinde kalır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(FIRSTORDER.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['T (°C)', '20', '40', '60', '80', '100', '0', '20', '40', '60', 'zaman (s)', 'su 40 °C']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /^Boş bir sıcaklık ve zaman grafiği.*tahminden sonra görünür\.$/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  const colorOf = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [pink, orange] = [await colorOf('gap'), await colorOf('tau')];
  /** Grafiğin bir dikdörtgeninde, verilen renge yakın pikseller */
  const count = async ([r, g, b]: [number, number, number], x: number, y: number, w: number, h: number) =>
    (await readPixels(page, x, y, w, h)).filter((p) => p[3] > 200 && Math.hypot(p[0] - r, p[1] - g, p[2] - b) < 30).length;
  const poleX = Math.round(timeX(l, 5));
  // Bayrağın direği ve 80 °C'lik suyun ilk sarkıtı bu iki dikdörtgendedir.
  const flag = () => count(orange, poleX - 2, l.plot.y + 14, 5, 20);
  const icicle = () => count(pink, l.plot.x - 3, tempY(l, 78), 6, 40);
  expect([await flag(), await icicle()]).toEqual([0, 0]);

  await predictOn(page, FIRSTORDER);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, FIRSTORDER)).toHaveValue('80');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['su 80 °C', 'τ = 5 s', 't = 5 s', '57,9 °C', '%63', '%95']));
  expect(await tableOf(page)).toEqual(expected(at(80, 5, 5)));
  const pole = await flag();
  expect(pole).toBeGreaterThanOrEqual(20);
  expect(await icicle()).toBeGreaterThan(200);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, width, height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, width, height)).toBe(still);

  // Ana etki: τ anındaki iki sıcaklık (32,6 ve 57,9 °C) 390 px telefonda en az 75 px ayrıdır; bayrak kıpırdamaz.
  expect(tempY(l, 32.64) - tempY(l, 57.93)).toBeGreaterThanOrEqual(75);
  await page.locator('.controls').getByRole('button', { name: 'Küçük basamak', exact: true }).click();
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['su 40 °C', 'τ = 5 s', '32,6 °C', '%63']));
  expect(await flag()).toBe(pole);
  expect(await icicle()).toBe(0);
});
