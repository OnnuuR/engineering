import { expect, test, type Page } from './support/test';
import { computeLayout, heightY, timeX } from '@/components/sims/secondorder/geometry';
import { LEGEND } from '@/components/sims/secondorder/renderer';
import { readoutRows, summaryText } from '@/components/sims/secondorder/text';
import type { SecondOrder } from '@/lib/physics/secondorder';
import { secondorderSim } from '@/lib/sim/secondorder.sim';
import { symbolText } from '@/lib/symbols';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { SECONDORDER } from './support/pages/ikinci-mertebe-cevap';
import { applyWideText } from './support/wide-text';

/**
 * İkinci mertebe görünümünün yalnızca tarayıcıda görülen yanları. Tepenin yüksekliği, ipin üstünde kalan parça,
 * bayrağın yeri ve bütün sönümlerdeki çakışmalar birim testlerindedir (`tests/unit/secondorder-view.test.ts`); burada
 * gerçek yazı tipi, iki görev (fare ve klavye) ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const at = (omega: number, zeta: number): SecondOrder => ({ omega, zeta });
const solve = (p: SecondOrder) => secondorderSim.solve({ ...p });
const expected = (p: SecondOrder) => readoutRows(solve(p), false).map((row) => squash(row.value));
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, SECONDORDER);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const p of [at(2, 0.3), at(3, 0.1), at(3, 0.25), at(2, 0.6), at(1, 0.9), at(3, 1.5)]) {
      const where = `${JSON.stringify(p)}${spacing ? ', geniş aralık' : ''}`;
      for (const [i, value] of [p.omega, p.zeta].entries()) await slider(page, SECONDORDER, i).fill(String(value));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(expected(p));
      await canvas(page).scrollIntoViewIfNeeded();
      const [, overshoot, , settling] = expected(p);
      const values = [overshoot === 'yok' ? 'aşım yok' : `${overshoot} aşım`, `oturma ${settling}${parseFloat(settling!.replace(',', '.')) > 8 ? ' →' : ''}`];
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

test('iki görev: ilki gösteri sonundan fareyle, ikincisi açılıştan klavyeyle; tempo aşımı değiştirmez, aşırı sönüm geciktirir', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, SECONDORDER);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, SECONDORDER, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(0, 2.8);
  await expect.poll(async () => Number(await slider(page, SECONDORDER, 0).inputValue())).toBeGreaterThan(2.6);
  expect((await tableOf(page)).slice(0, 2)).toEqual(['1,37 m', '%37']);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(1, 0.7);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Klavyeyle, açılıştan: en hızlı tempoda bile en büyük sönüm geç oturur; sönüm azalınca görev biter.
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect.poll(() => tableOf(page)).toEqual(expected(at(1, 0.3)));
  await slider(page, SECONDORDER, 0).focus();
  await page.keyboard.press('End');
  await slider(page, SECONDORDER, 1).focus();
  await page.keyboard.press('End');
  await expect.poll(() => tableOf(page)).toEqual(expected(at(3, 1.5)));
  await expect(taskState(page, 1)).not.toHaveText('✓');
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft');
  await expect.poll(() => tableOf(page)).toEqual(expected(at(3, 1)));
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solve(at(3, 1)), false));
});

test('kilitli kapıda iz, tepe, bayrak ve değer yok; açılınca gösteri sonu durağan karedir, renkler lejanttakidir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(SECONDORDER.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['yükseklik (m)', '0', '0,50', '1,50', 'hedef', '1,00', 'ip', '1,20', '0', '2', '4', '6', '8', 'zaman (s)']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /^Boş bir yükseklik ve zaman grafiği.*tahminden sonra görünür\.$/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  const colorOf = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [white, red, pink, orange] = [await colorOf('trace'), await colorOf('over'), await colorOf('target'), await colorOf('settling')];
  /** Tuvalin bir dikdörtgeninde, verilen renge yakın pikseller */
  const count = async ([r, g, b]: [number, number, number], x: number, y: number, w: number, h: number) =>
    (await readPixels(page, x, y, w, h)).filter((p) => p[3] > 200 && Math.hypot(p[0] - r, p[1] - g, p[2] - b) < 25).length;
  // Gösteri sonunda (ωₙ = 2, ζ = 0,3): tepe 1,65 s'de 1,37 m, iz 1,17-2,24 s arasında ipin üstünde, bayrak 5,6 s'de.
  const cap = () => count(red, timeX(l, 1.15), heightY(l, 1.39), timeX(l, 2.25) - timeX(l, 1.15), heightY(l, 1.22) - heightY(l, 1.39));
  const bar = () => count(pink, timeX(l, 1.647) - 2, heightY(l, 1.32), 4, heightY(l, 1.23) - heightY(l, 1.32));
  const pole = () => count(orange, timeX(l, 5.615) - 2, heightY(l, 0.8), 4, heightY(l, 0.1) - heightY(l, 0.8));
  const rise = () => count(white, timeX(l, 0.3), heightY(l, 0.7), timeX(l, 1) - timeX(l, 0.3), heightY(l, 0.3) - heightY(l, 0.7));
  expect([await cap(), await bar(), await pole(), await rise()]).toEqual([0, 0, 0, 0]);

  await predictOn(page, SECONDORDER);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, SECONDORDER)).toHaveValue('2');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['%37 aşım', 'oturma 5,6 s']));
  expect(await tableOf(page)).toEqual(expected(at(2, 0.3)));
  await expect(canvas(page)).toHaveAttribute('aria-label', /1,65\ss sonra 1,37\sm yükseklikte tepe yapar/);
  for (const [name, seen] of [['kırmızı parça', await cap()], ['aşım çubuğu', await bar()], ['bayrak', await pole()], ['iz', await rise()]] as const) expect(seen, name).toBeGreaterThan(20);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(symbolText(text))));
  const still = await digestPixels(page, 0, 0, width, height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, width, height)).toBe(still);

  // Ana etki: 390 px telefonda aynı yükseklikteki iki tepe (3,29 ve 1,65 s) en az 50 px ayrıdır.
  expect(timeX(l, 3.293) - timeX(l, 1.647)).toBeGreaterThanOrEqual(50);
  await page.locator('.controls').getByRole('button', { name: 'Hafif sönüm', exact: true }).click();
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['%53 aşım', 'oturma 9,8 s →']));
  expect(await pole()).toBe(0);
});
