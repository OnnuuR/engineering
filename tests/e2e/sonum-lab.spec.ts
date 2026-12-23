import { expect, test, type Page } from './support/test';
import { computeLayout, onDoor, timeX, type Layout } from '@/components/sims/doorcloser/geometry';
import { HOLD_SECONDS } from '@/components/sims/doorcloser/loop';
import { LEGEND, readoutRows, summaryText } from '@/components/sims/doorcloser/text';
import type { Door } from '@/lib/physics/doorcloser';
import { doorcloserSim } from '@/lib/sim/doorcloser.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { SONUM_REJIMLERI } from './support/pages/sonum-rejimleri';
import { applyWideText } from './support/wide-text';

/**
 * Sönümlü kapı görünümünün yalnızca tarayıcıda görülen yanları. Yelpazenin açıları, yönü ve renkleri, eğri, kapanma
 * çizgisi ve bütün aralıktaki çakışmalar birim testlerindedir (`tests/unit/doorcloser-view.test.ts`); burada gerçek
 * yazı tipi, kanadın hareketi ile iki görev (fare ve klavye) ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const zetaSlider = (page: Page) => slider(page, SONUM_REJIMLERI, 0);
const wnSlider = (page: Page) => slider(page, SONUM_REJIMLERI, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const at = (zeta: number, wn: number): Door => ({ zeta, wn });
const solve = (door: Door) => doorcloserSim.solve({ ...door });
const expected = (door: Door) => readoutRows(solve(door), false).map((row) => squash(row.value));
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page): Promise<Layout> => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};

/** Beyaz kanadın açısı [°], piksellerden: menteşenin çevresindeki yayda beyaz noktaların ortası. */
const leafAngle = (page: Page, { hinge, radius }: Layout): Promise<number> =>
  canvas(page).evaluate(
    (el, { x, y, r }) => {
      const surface = el as HTMLCanvasElement;
      const ctx = surface.getContext('2d')!;
      const k = surface.width / surface.clientWidth;
      const white: number[] = [];
      for (let angle = -90; angle <= 95; angle += 0.5) {
        const a = (angle * Math.PI) / 180;
        const [red, green, blue] = ctx.getImageData(Math.round((x + r * Math.cos(a)) * k), Math.round((y - r * Math.sin(a)) * k), 1, 1).data;
        if (red! > 215 && green! > 215 && blue! > 215) white.push(angle);
      }
      return white.reduce((sum, angle) => sum + angle, 0) / white.length;
    },
    { x: hinge.x, y: hinge.y, r: 0.8 * radius },
  );

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, SONUM_REJIMLERI);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const door of [at(3, 2), at(0.1, 3), at(0.1, 1), at(0.96, 2), at(1, 2)]) {
      const where = `${JSON.stringify(door)}${spacing ? ', geniş aralık' : ''}`;
      await zetaSlider(page).fill(String(door.zeta));
      await wnSlider(page).fill(String(door.wn));
      const cells = expected(door);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(cells);
      await canvas(page).scrollIntoViewIfNeeded();
      const [regime, over, , , closing] = cells;
      const beyond = (solve(door).closing as number) > 10 ? ' →' : '';
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([regime, `taşma ${over}`, `kapanma ${closing}${beyond}`, '0 s']));
      const { texts, width } = await recordedFrame(page);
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

test('kanat tutulur, bırakılır ve duraklatılır; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır', async ({ page }) => {
  test.setTimeout(60_000);
  await openGateAfterDemoOf(page, SONUM_REJIMLERI);
  await canvas(page).scrollIntoViewIfNeeded();
  const l = await layoutOf(page);
  // Aşırı sönümlü kapı: kanat 90°'den bırakılır ve açık yanda, hep aynı yöne döner.
  await expect.poll(() => leafAngle(page, l), { intervals: [50], timeout: 10_000 }).toBeLessThan(70);
  const passing = await leafAngle(page, l);
  expect(passing).toBeGreaterThan(5);
  await page.waitForTimeout(400);
  expect(await leafAngle(page, l)).toBeLessThan(passing);
  await page.getByRole('button', { name: 'Hareketi durdur' }).click();
  await page.waitForTimeout(100);
  const frozen = await leafAngle(page, l);
  await page.waitForTimeout(300);
  expect(await leafAngle(page, l)).toBe(frozen);
  await page.getByRole('button', { name: 'Hareketi oynat' }).click();

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: ReturnType<typeof zetaSlider>, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(zetaSlider(page), 0.8);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  // Ayar değişince kanat hemen 90°'ye döner ve tutulur.
  await canvas(page).scrollIntoViewIfNeeded();
  await wnSlider(page).fill('1');
  await expect.poll(() => leafAngle(page, l), { intervals: [20], timeout: (HOLD_SECONDS * 1000) / 2 }).toBeCloseTo(90, 0);
  await drag(zetaSlider(page), 0.3);
  await expect(taskState(page, 1)).toHaveText('✓');
  // Az sönümlü kapıda kanat öbür yana, çerçevenin altına geçer.
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => leafAngle(page, l), { intervals: [50], timeout: 12_000 }).toBeLessThan(-15);
  // Özet durulunca okunur ve iki kontrolü de söyler.
  const door = at(Number(await zetaSlider(page).inputValue()), 1);
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solve(door), false));

  // Baştan: klavyeyle, açılış durumundan; hareket azaltılmışken gösteri beklenmez.
  await page.evaluate(() => localStorage.clear());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await openGateAfterDemoOf(page, SONUM_REJIMLERI);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(zetaSlider(page)).toHaveValue('0.2');
  await zetaSlider(page).focus();
  const press = async (times: number) => {
    for (let i = 0; i < times; i++) await page.keyboard.press('ArrowRight');
  };
  await press(2);
  await expect(zetaSlider(page)).toHaveValue('0.24');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await press(1);
  await expect(taskState(page, 1)).toHaveText('✓');
  await press(20);
  await expect(zetaSlider(page)).toHaveValue('0.66');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await press(1);
  await expect(taskState(page, 0)).toHaveText('✓');
});

test('kilitli kapıda yelpaze, eğri ve süre yok; açılınca gösteri sonu durağan karedir, az sönümde öbür yan lejantın pembesidir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(SONUM_REJIMLERI.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['açık yan', 'öbür yan', '90°', '0°', '−90°', '0', '2', '4', '6', '8', '10 s']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /^Üstten görünen.*okumalar tahminden sonra görünür\.$/);

  const l = await layoutOf(page);
  const colorOf = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [blue, pink, green] = [await colorOf('open'), await colorOf('other'), await colorOf('closed')];
  /** Noktanın 6 px'lik çevresinde, verilen renge yakın pikseller */
  const near = async ([x, y]: readonly [number, number], [r, g, b]: readonly [number, number, number]) =>
    (await readPixels(page, x - 3, y - 3, 6, 6)).filter((p) => p[3] > 200 && Math.hypot(p[0] - r, p[1] - g, p[2] - b) < 40).length;
  /** Kapının bu açıklıktaki çizgisinin üstünde */
  const count = (angle: number, color: readonly [number, number, number]) => near(onDoor(l, angle, 0.85 * l.radius), color);
  /** Gösteri sonundaki kapanma anının (8,51 s) grafikteki çizgisi, eğrinin altında */
  const closingLine = () => near([timeX(l, 8.511), l.plot.zero + l.plot.half / 2], green);
  // Tam saniyelerdeki yerler: ζ = 3'te 1, 2 ve 3 s sonra 66°, 47° ve 33°; ζ = 0,1'de 1 ve 2 s sonra −23° ve −45°.
  const open = () => Promise.all([65.8, 46.7, 33.1].map((angle) => count(angle, blue)));
  const other = () => Promise.all([-23.2, -44.8].map((angle) => count(angle, pink)));
  expect(await leafAngle(page, l)).toBeCloseTo(90, 0);
  expect([...(await open()), ...(await other()), await closingLine()]).toEqual([0, 0, 0, 0, 0, 0]);

  await predictOn(page, SONUM_REJIMLERI);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(zetaSlider(page)).toHaveValue('3');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['aşırı sönümlü', 'taşma yok', 'kapanma 8,51 s', '1 s', '2 s', '3 s', '5 s']));
  expect(await tableOf(page)).toEqual(expected(at(3, 2)));
  for (const pixels of await open()) expect(pixels).toBeGreaterThan(8);
  expect(await other()).toEqual([0, 0]);
  expect(await closingLine()).toBeGreaterThanOrEqual(6);
  expect(await page.locator('.legend .swatch--reference').evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('dashed');
  expect(await leafAngle(page, l)).toBeCloseTo(90, 0);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  await page.locator('.controls').getByRole('button', { name: 'Az sönümlü', exact: true }).click();
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['az sönümlü', 'taşma 66°', '48°', '25°']));
  for (const pixels of await other()) expect(pixels).toBeGreaterThan(8);
  // Hazır gelen durum görevi bitirmez.
  await expect(page.locator('.challenges .state', { hasText: '✓' })).toHaveCount(0);
});
