import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/isolation/geometry';
import { LEGEND } from '@/components/sims/isolation/renderer';
import { readoutRows, stageLabel, summaryText } from '@/components/sims/isolation/text';
import { isolationSim, type IsolationParams } from '@/lib/sim/isolation.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { ILETILEBILIRLIK } from './support/pages/iletilebilirlik';
import { applyWideText } from './support/wide-text';

/**
 * Titreşim yalıtımı görünümünün yalnızca tarayıcıda görülen yanları. Yazıların 1173 durumda eğriye, çubuklara ve
 * oynayan parçalara binmemesi, ölçek, hareketin yönü ve kilit birim testlerindedir (`tests/unit/isolation-view.test.ts`);
 * burada gerçek yazı tipi, iki görev (hareket açık, fare ve klavye), hareketin modele bağı ve kilitli kapı ile durağan
 * gösteri sonu sınanır.
 */
const zetaSlider = (page: Page) => slider(page, ILETILEBILIRLIK, 0);
const rSlider = (page: Page) => slider(page, ILETILEBILIRLIK, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solved = (state: IsolationParams) => isolationSim.solve({ ...state });
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const expected = (state: IsolationParams, locked = false) => readoutRows(solved(state), locked).map((row) => squash(row.value));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = (frame: Frame) => frame.texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

/**
 * Duran sahte saati 2,5 saniye ilerletir (kare başına 16 ms; makinenin hızına bağlı değildir) ve tabla ile zeminin yerini
 * her karede çizim kaydından okur: tablanın salınımı bölü zemininki, zeminin bir turunun süresi [s].
 */
async function swingOf(page: Page): Promise<{ ratio: number; period: number }> {
  type Path = Array<[time: number, plate: number, floor: number]>;
  await page.evaluate(() => {
    const view = window as unknown as { __frame: Frame; __path: Path };
    const path: Path = (view.__path = []);
    const read = (now: number) => {
      // Bu kadar geniş ve ince iki dikdörtgen vardır: altta zeminin üst yüzü, üstte tabla.
      const tops = view.__frame.bars.filter((bar) => bar.right - bar.left > 90 && bar.bottom - bar.top < 10).map((bar) => bar.top);
      path.push([now / 1000, Math.min(...tops), Math.max(...tops)]);
      if (path.length < 150) requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  });
  await page.clock.runFor(2500);
  const path = await page.evaluate(() => (window as unknown as { __path: Path }).__path);
  const [plate, floor] = [path.map((row) => row[1]), path.map((row) => row[2])];
  const span = (tops: number[]) => Math.max(...tops) - Math.min(...tops);
  // Zemin denge konumundan yarım turda bir geçer.
  const rest = (Math.max(...floor) + Math.min(...floor)) / 2;
  const passes = path.flatMap(([time, , y], i) => (i > 0 && (y < rest) !== (path[i - 1]![2] < rest) ? [time] : []));
  return { ratio: span(plate) / span(floor), period: (2 * (passes.at(-1)! - passes[0]!)) / (passes.length - 1) };
}

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, ILETILEBILIRLIK);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of [{ r: 3, zeta: 1 }, { r: 0.95, zeta: 0.2 }, { r: 1.4, zeta: 1 }, { r: 0.1, zeta: 0.2 }, { r: 3.5, zeta: 0.2 }]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await rSlider(page).fill(String(state.r));
      await zetaSlider(page).fill(String(state.zeta));
      const rows = expected(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(async () => drawn(await recordedFrame(page)), { message: where }).toEqual(expect.arrayContaining([`T = ${rows[0]}`, rows[0], 'büyütür', 'yalıtır']));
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
});

test('hareket modeldeki oranda ve tempoda sürer, duraklatılır; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır', async ({ page }) => {
  test.setTimeout(60_000);
  await recordCanvas(page);
  await openGateAfterDemoOf(page, ILETILEBILIRLIK);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await sizeOf(page);
  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  const first = await digest();
  await expect.poll(digest).not.toBe(first);
  await page.getByRole('button', { name: 'Hareketi durdur' }).click();
  await page.waitForTimeout(100);
  const frozen = await digest();
  await page.waitForTimeout(300);
  expect(await digest()).toBe(frozen);
  await page.getByRole('button', { name: 'Hareketi oynat' }).click();

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: ReturnType<typeof rSlider>, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(rSlider(page), 0.75);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(rSlider(page), 3.3);
  await drag(zetaSlider(page), 0.6);
  await expect(taskState(page, 1)).toHaveText('✓');
  // Özet durulunca okunur; iki kontrolün değerini de söyler.
  const now: IsolationParams = { r: Number(await rSlider(page).inputValue()), zeta: Number(await zetaSlider(page).inputValue()) };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solved(now), false));

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, ILETILEBILIRLIK);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(zetaSlider(page)).toHaveValue('0.2');
  await expect(rSlider(page)).toHaveValue('3');
  await zetaSlider(page).focus();
  await page.keyboard.press('End');
  await rSlider(page).focus();
  await page.keyboard.press('Home');
  await expect(rSlider(page)).toHaveValue('0.1');
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await expect(rSlider(page)).toHaveValue('0.4');
  await expect(taskState(page, 0)).toHaveText('✓');
  await page.keyboard.press('End');
  await zetaSlider(page).focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
  await expect(zetaSlider(page)).toHaveValue('0.55');
  await expect(taskState(page, 1)).toHaveText('✓');

  // Görünümün modele bağı: tabla zeminin T katı oynar; zeminin doğal frekansta iki saniye süren turu r katı hızlanır.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  for (const [r, zeta, trans] of [[3, 1, 0.608], [1, 0.2, 2.693]] as const) {
    await rSlider(page).fill(String(r));
    await zetaSlider(page).fill(String(zeta));
    await canvas(page).scrollIntoViewIfNeeded();
    await page.clock.runFor(100);
    const { ratio, period } = await swingOf(page);
    expect(ratio, `r ${r}, ζ ${zeta}: genlik oranı`).toBeCloseTo(trans, 2);
    expect(period, `r ${r}: bir tur [s]`).toBeCloseTo(2 / r, 1);
  }
});

test('kilitli kapıda cihaz, çubuğu, eğriler ve değer yok; kapıdan sonra gösteri sonu durağan karedir ve cihazın çubuğu üç katıdır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(ILETILEBILIRLIK.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await sizeOf(page);
  const l = computeLayout(size.width, size.height);
  await expect.poll(async () => drawn(await recordedFrame(page))).toEqual(['yay', 'sönümleyici', 'zemin', '1', '0', '1', '2', 'T', '1', '√2', '2', '3', 'frekans oranı r']);
  const colorOf = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [floor, device] = [await colorOf('floor'), await colorOf('device')];
  /** Bir sütunda, lejantın renginde boyanmış pikseller [CSS px] */
  const painted = async (x: number, y: number, height: number, color: [number, number, number]) => {
    const scale = await canvas(page).evaluate((el) => (el as HTMLCanvasElement).width / el.clientWidth);
    const pixels = await readPixels(page, x, y, 1 / scale, height);
    return pixels.filter((p) => p[3] > 200 && Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 25).length / scale;
  };
  const deviceBar = () => painted(l.bars.deviceX - 6, 0, l.bars.base, device);
  const plate = () => painted(l.mount.cx - l.mount.halfW + 6, 0, l.mount.floor, device);
  const curve = () => painted(l.plot.x + l.plot.w * 0.9, l.plot.y, l.plot.h, device);
  expect([await deviceBar(), await plate(), await curve()]).toEqual([0, 0, 0]);
  // Zeminin çubuğu, lejanttaki renkle, T = 1 boyundadır.
  expect(Math.abs((await painted(l.bars.floorX - 6, 0, l.bars.base, floor)) - l.unit)).toBeLessThan(2);
  expect(await tableOf(page)).toEqual(['—', '—', '—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Okumalar tahminden sonra görünür\.$/);

  await predictOn(page, ILETILEBILIRLIK);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(zetaSlider(page)).toHaveValue('1');
  await expect.poll(async () => drawn(await recordedFrame(page))).toEqual(expect.arrayContaining(['T = 0,61', 'büyütür', 'yalıtır']));
  expect(await tableOf(page)).toEqual(expected({ r: 3, zeta: 1 }));
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solved({ r: 3, zeta: 1 }), false));
  const after = await deviceBar();
  expect(Math.abs(after - 0.6083 * l.unit)).toBeLessThan(2);
  expect(await plate()).toBeGreaterThan(6);
  expect(await curve()).toBeGreaterThan(2);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // Ana etki: sönüm geri alınınca cihazın çubuğu üçte birine iner.
  await zetaSlider(page).fill('0.2');
  await expect.poll(async () => drawn(await recordedFrame(page))).toContain('T = 0,19');
  const before = await deviceBar();
  expect(after / before).toBeGreaterThan(2.6);
  expect(after - before).toBeGreaterThan(23);
});
