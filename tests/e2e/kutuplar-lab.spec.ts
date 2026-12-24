import { expect, test, type Page } from './support/test';
import { curveOf, computeLayout, dipOf, mapX, mapY, responseY, timeX, type Layout, type Pixel } from '@/components/sims/splane/geometry';
import { readoutRows, summaryText } from '@/components/sims/splane/text';
import { bareResponseAt, responseAt, type PoleZero } from '@/lib/physics/splane';
import { splaneSim } from '@/lib/sim/splane.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { SPLANE, placeMarks } from './support/pages/kutuplar-ve-sifirlar';
import { applyWideText } from './support/wide-text';

/**
 * s düzlemi görünümünün yalnızca tarayıcıda görülen yanları. İşaretlerin yeri, eğrinin yönü, zarf ve bütün durumlardaki
 * çakışmalar birim testlerindedir (`tests/unit/splane-view.test.ts`); burada gerçek yazı tipi, haritada sürükleme, iki
 * görev ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const at = (sigma: number, omega: number, inverse: number): PoleZero => ({ sigma, omega, inverse });
const solve = (p: PoleZero) => splaneSim.solve({ ...p });
const expected = (p: PoleZero) => readoutRows(solve(p), false).map((row) => squash(row.value));
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page): Promise<Layout> => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};
const values = async (page: Page) => Promise.all([0, 1, 2].map(async (index) => Number(await slider(page, SPLANE, index).inputValue())));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; sayılar tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, SPLANE);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const p of [at(-1, 3, 0.5), at(-1, 3, -0.5), at(-3, 4, -0.1), at(-3, 1.5, 0.02), at(0.5, 1.5, 0.5), at(0, 4, 0.5), at(-0.25, 4, 0.36), at(-2, 2, 0)]) {
      const where = `${JSON.stringify(p)}${spacing ? ', geniş aralık' : ''}`;
      await placeMarks(page, p.sigma, p.omega, p.inverse);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(expected(p));
      await canvas(page).scrollIntoViewIfNeeded();
      const [zero, , , settling, start] = expected(p);
      await expect.poll(() => drawn(page), { message: where }).toContain(`ilk hareket ${start}`);
      const { texts, width } = await recordedFrame(page);
      const written = texts.map(({ text }) => squash(text));
      expect(written.find((text) => text.startsWith('otur'))!.replace(' →', ''), where).toBe(settling === '—' ? 'oturmaz' : `oturma ${settling}`);
      expect(written.some((text) => text.includes(zero!.replace(' rad/s', ''))), `${where}: ${zero}`).toBe(true);
      const { height } = await layoutOf(page);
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

test('iki görev: ilki gösteri sonundan × haritada sürüklenerek, ikincisi açılıştan klavyeyle; yükselmek çabuklaştırmaz, sola gitmek çabuklaştırır', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, SPLANE);
  await canvas(page).scrollIntoViewIfNeeded();
  const l = await layoutOf(page);
  const handle = page.locator('.stage .handle');
  /** Halkayı haritada verilen rad/s kadar sürükler; halka üstteki ×'in tam üstündedir. */
  const drag = async (real: number, imaginary: number) => {
    const [stage, box] = [(await canvas(page).boundingBox())!, (await handle.boundingBox())!];
    const [, sigma, omega] = await values(page);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    expect([Math.abs(x - stage.x - mapX(l, sigma!)) < 1, Math.abs(y - stage.y - mapY(l, omega!)) < 1]).toEqual([true, true]);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + real * l.unit, y - imaginary * l.unit, { steps: 8 });
    await page.mouse.up();
  };
  await drag(0, 1);
  expect(await values(page)).toEqual([0.5, -1, 4]);
  await expect.poll(() => tableOf(page)).toEqual(expected(at(-1, 4, 0.5)));
  await page.waitForTimeout(900);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(-1.75, 0);
  expect(await values(page)).toEqual([0.5, -2.75, 4]);
  await expect.poll(() => tableOf(page)).toEqual(expected(at(-2.75, 4, 0.5)));
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  // Düğme bırakıldıktan sonra fare kutbu sürüklemez.
  await page.mouse.move(5, 5);
  expect(await values(page)).toEqual([0.5, -2.75, 4]);

  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect.poll(() => tableOf(page)).toEqual(expected(at(-1, 3, -0.5)));
  await slider(page, SPLANE, 0).focus();
  await page.keyboard.press('End');
  await expect.poll(() => tableOf(page)).toEqual(expected(at(-1, 3, 0.5)));
  await expect(taskState(page, 1)).not.toHaveText('✓');
  for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowLeft');
  await expect.poll(() => tableOf(page)).toEqual(expected(at(-1, 3, 0.2)));
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solve(at(-1, 3, 0.2)), false));
});

test('kilitli kapıda harita var, cevap yok; açılınca gösteri sonu durağan karedir, ○ sağ yarıdadır ve renkler lejanttakidir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(SPLANE.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['×: söner', '×: büyür', 'kare: 1 rad/s', 'σ = −1,00', 'ω_d = 3,00', 'z = −2,00', '−1', '0', '1', '2', '3', '0', '2', '4', '6 s']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Grafik boştur; eğri ve okumalar tahminden sonra görünür\.$/);
  expect(await canvas(page).getAttribute('aria-label')).not.toMatch(/aşağı|oturur/);
  const l = await layoutOf(page);
  const shown = at(-1, 3, 0.5);
  const token = async (name: string) =>
    (await page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id), name)).match(/[\da-f]{2}/gi)!.map((hex) => Number.parseInt(hex, 16));
  /** Modelin verdiği yerdeki pikselin bir renge uzaklığı: 3 × 3 px içindeki en yakını */
  const away = async (color: readonly number[], [x, y]: Pixel) =>
    Math.min(...(await readPixels(page, x - 1, y - 1, 3, 3)).map((p) => Math.hypot(p[0] - color[0]!, p[1] - color[1]!, p[2] - color[2]!)));
  const [orange, blue, white, pink] = [await token('--c-dynamic'), await token('--c-static'), await token('--text'), await token('--c-mark')];
  const ringAt = (zero: number): Pixel => [mapX(l, zero), mapY(l, 0) - 6];
  // Eğrinin üstünde üç yer: dibe inerken, tepede ve oturunca
  const onCurve = [0.12, 1.31, 5.5].map((t): Pixel => [timeX(l, t), responseY(l, responseAt(shown, t))]);
  const dip = dipOf(l, shown)!;
  const between: Pixel = [timeX(l, 0.42), responseY(l, (responseAt(shown, 0.42) + bareResponseAt(shown, 0.42)) / 2)];
  for (const place of onCurve) expect(await away(white, place)).toBeGreaterThan(60);
  expect([(await away(orange, [mapX(l, -1), mapY(l, 3)])) < 25, (await away(blue, ringAt(-2))) < 25, (await away(blue, ringAt(2))) > 60, (await away(blue, dip)) > 60]).toEqual([true, true, true, true]);
  const empty = (await readPixels(page, between[0], between[1], 1, 1))[0]!;

  await predictOn(page, SPLANE);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, SPLANE)).toHaveValue('0.5');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['z = 2,00', 'ilk hareket 0,63 aşağı', 'oturma 4,7 s']));
  expect(await tableOf(page)).toEqual(expected(shown));
  await expect(canvas(page)).toHaveAttribute('aria-label', /sıfır düşey eksenin 2,00\srad\/s sağında\. Basamak cevabı önce 0,63 aşağı iner, sonra sönen bir salınımla 1'e oturur/);
  for (const place of onCurve) expect(await away(white, place)).toBeLessThan(25);
  expect([(await away(orange, [mapX(l, -1), mapY(l, 3)])) < 25, (await away(orange, [mapX(l, -1), mapY(l, -3)])) < 25], '×’ler yerinde').toEqual([true, true]);
  expect([(await away(blue, ringAt(2))) < 25, (await away(blue, ringAt(-2))) > 60, (await away(blue, dip)) < 25], '○ sağda, dip işaretli').toEqual([true, true, true]);
  expect(await away(pink, [timeX(l, 0.08), responseY(l, 1)])).toBeLessThan(25);
  // Sıfırın katkısı: eğri ile sıfırsız eşinin arası boşken maviye döner.
  const filled = (await readPixels(page, between[0], between[1], 1, 1))[0]!;
  expect(filled[2] - empty[2]).toBeGreaterThan(30);
  expect(filled[2]).toBeGreaterThan(filled[0] + 30);
  // Rengin anlamını yalnızca lejant söyler: her satırın yazısı ile rengi aynı <li>'den okunur, eşleme elle yazılıdır.
  const key = await page
    .locator('.legend[data-sim-key] li')
    .evaluateAll((items) => items.map((item) => ({ text: item.textContent ?? '', color: getComputedStyle(item.querySelector('.swatch')!).backgroundColor })));
  const rgb = (color: readonly number[]) => `rgb(${color.join(', ')})`;
  expect(key.map(({ text, color }) => [squash(text), color])).toEqual([
    ['Kutuplar (×), zarf (kesikli) ve oturma süresi', rgb(orange)],
    ['Sıfır (○) ve cevaba katkısı', rgb(blue)],
    ['Basamak cevabı', rgb(white)],
    // Aynı beyazın yarı saydamı
    ['Aynı kutuplar, sıfır yok', expect.stringMatching(/[ ,]0\.5\)$/)],
    ['Kararlı sistemin son değeri: 1', rgb(pink)],
  ]);
  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);

  // Ana etki: 390 px telefonda eğri başta en az 60 px aşağıya döner; dip sıfır çizgisinin en az 20 px altındadır.
  const gap = Math.max(...curveOf(l, shown).map(([, y], i) => Math.abs(y - curveOf(l, at(-1, 3, -0.5))[i]![1])));
  expect(gap).toBeGreaterThanOrEqual(60);
  expect(dip[1] - responseY(l, 0)).toBeGreaterThanOrEqual(20);
  await page.locator('.controls').getByRole('button', { name: 'Sıfırsız +0,25 ± j2', exact: true }).click();
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['sıfır yok', 'oturmaz', 'ilk hareket yukarı']));
  await expect(page.locator('.alerts .alert--bad')).toHaveText(/^Kararsız: kutuplar düşey eksenin sağında\./);
});
