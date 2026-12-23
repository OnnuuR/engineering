import { expect, test, type Page } from './support/test';
import { computeLayout, place, stressX } from '@/components/sims/dislocation/geometry';
import { WAITING } from '@/components/sims/dislocation/labels';
import { LEGEND } from '@/components/sims/dislocation/renderer';
import { readoutRows, stageLabel, summaryText } from '@/components/sims/dislocation/text';
import { forest, type Point } from '@/lib/physics/dislocation';
import { dislocationSim, type DislocationParams } from '@/lib/sim/dislocation.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Rgba } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { DISLOKASYON } from './support/pages/dislokasyon-ve-peklesme';
import { applyWideText } from './support/wide-text';

/**
 * Orman ve ip görünümünün yalnızca tarayıcıda görülen yanları. Ağaçların sayısı, ipin yayları ve yönü, çubukların ölçeği ve
 * yazıların bütün durumlarda çakışmaması birim testlerindedir (`tests/unit/dislocation-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const at = (density: number, stress: number): DislocationParams => ({ density, stress });
/** Açılış ve gösteri sonu */
const [OPEN, END] = [at(1000, 150), at(1, 150)];
const solve = (state: DislocationParams) => dislocationSim.solve({ ...state });
const rowsOf = (state: DislocationParams) => readoutRows(solve(state), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page) => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};
type Layout = Awaited<ReturnType<typeof layoutOf>>;
const pixelAt = async (page: Page, x: number, y: number): Promise<Rgba> => (await readPixels(page, x, y, 0.5, 0.5))[0]!;
/** Pencerenin verilen yüksekliğinde [µm], bütün ağaçlardan ve ortadaki oklardan uzak bir nokta */
function clearing(l: Layout, density: number, y: number): Point {
  const trees = forest(density, l.span);
  const xs = Array.from({ length: 160 }, (_, i) => (0.1 + (0.25 * i) / 160) * l.span);
  const room = (x: number) => Math.min(...trees.map((tree) => Math.hypot(tree[0] - x, tree[1] - y)));
  return [xs.reduce((a, b) => (room(b) > room(a) ? b : a)), y];
}
/** O nokta boyalı mı: ip oradan geçti mi? Boyanmamış pencere neredeyse saydamdır. */
async function paintedAt(page: Page, l: Layout, density: number, y: number): Promise<boolean> {
  const [x, top] = place(l, clearing(l, density, y));
  const pixel = await pixelAt(page, x, top);
  return pixel[3] > 45 && pixel[0] > pixel[1] + 60;
}

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, DISLOKASYON);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    // Gösteri sonu, açılış, çubuğun ortasında biten dayanım, iki uzun çubuk, boş çubuk
    for (const state of [END, OPEN, at(271, 200), at(1000, 400), at(136, 0)]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await slider(page, DISLOKASYON, 0).fill(String(state.density));
      await slider(page, DISLOKASYON, 1).fill(String(state.stress));
      const [strength, rope] = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      await canvas(page).scrollIntoViewIfNeeded();
      // Dar tuvalde değer adsız da yazılabilir; değerin kendisi her durumda tuvaldedir.
      const values = async () => (await drawn(page)).map((text) => text.replace(/^σ(?:_akma)? = /, '').replace(/^1 mm³'te (\d+) km$/, '$1 km/mm³'));
      await expect.poll(values, { message: where }).toEqual(expect.arrayContaining([`${state.density} km/mm³`, `ip ${rope}`, `${state.stress} MPa`, strength, '200 nm']));
      const { texts } = await recordedFrame(page);
      const { width, height } = await layoutOf(page);
      const found: string[] = [];
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) {
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) found.push(`"${a.text}" ile "${b.text}"`);
        }
        if (a.left < -0.5 || a.right > width + 0.5 || a.top < -0.5 || a.bottom > height + 0.5) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: biri fareyle, biri klavyeyle; özet iki kaydırıcıyı da izler; kurtulan ip aşağıdan yukarı boyayarak geçer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, DISLOKASYON);
  const [density, stress] = [slider(page, DISLOKASYON, 0), slider(page, DISLOKASYON, 1)];
  await expect.poll(() => tableOf(page)).toEqual(rowsOf(END));
  /** Kaydırıcının tutamacını fareyle `to` değerinin yerine sürükler. */
  const drag = async (index: 0 | 1, to: number) => {
    const target = slider(page, DISLOKASYON, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // Fareyle: gerilme 200 MPa, orman ipi durduracak kadar sık.
  await drag(1, 200);
  await expect(stress).toHaveValue('200');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(0, 303);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Klavyeyle: en sık orman, en büyük gerilme.
  await density.focus();
  await page.keyboard.press('End');
  await expect(density).toHaveValue('1000');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await stress.focus();
  await page.keyboard.press('End');
  await expect(stress).toHaveValue('400');
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: DislocationParams) => {
    await expect(status).toHaveText(summaryText(state, solve(state), false));
    expect(await tableOf(page)).toEqual(rowsOf(state));
  };
  await says(at(1000, 400));
  await page.keyboard.press('ArrowLeft');
  await says(at(1000, 390));
  await density.focus();
  await page.keyboard.press('ArrowLeft');
  await says(at(991, 390));

  // Hareket açıkken ip, kurtulduğu anda pencereyi bir kez geçer. Sayfanın saati elle ilerletilir.
  await density.fill('136');
  await stress.fill('150');
  await expect.poll(() => tableOf(page)).toEqual(rowsOf(at(136, 150)));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  await canvas(page).scrollIntoViewIfNeeded();
  const l = await layoutOf(page);
  const painted = () => Promise.all([0.25, 0.75].map((y) => paintedAt(page, l, 127, y)));
  expect(await painted()).toEqual([false, false]);
  await density.fill('127');
  await page.clock.runFor(100);
  expect(await tableOf(page)).toEqual(rowsOf(at(127, 150)));
  expect(await painted(), 'ip yolun başında').toEqual([false, false]);
  await page.clock.runFor(600);
  expect(await painted(), 'ip yolun yarısında: arkası boyalı, önü değil').toEqual([true, false]);
  await page.clock.runFor(1000);
  expect(await painted(), 'ip geçti').toEqual([true, true]);
});

test('kilitli kapıda gerilme, dayanım ve hüküm yok; kapıdan sonra gösteri sonu durağan karedir: boyalı pencere, tepede ip, kısa dayanım çubuğu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(DISLOKASYON.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['200 nm', 'kayma düzlemi, tepeden', ...WAITING]);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(page.locator('[data-sim-toolbar] p')).toHaveText('Ormanı seyrelt ya da gerilmeyi artır: ip ne zaman kurtulur?');
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(OPEN, solve(OPEN), true));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);

  const l = await layoutOf(page);
  const names = ['--c-mark', '--c-loss', '--c-dynamic', '--c-elevation'] as const;
  const colors = await page.evaluate((ids) => ids.map((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim()), names);
  const [pink, gray, orange, green] = colors.map((hex) => hex.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16))) as [number[], number[], number[], number[]];
  const is = (pixel: Rgba, color: readonly number[]) => pixel[3] > 200 && Math.hypot(...color.map((channel, i) => channel - pixel[i]!)) < 24;
  /** Çubuğun, `mpa` değerinin hemen solundaki ve sağındaki rengi */
  const ends = async (bar: 'stress' | 'strength', mpa: number, color: readonly number[]) => {
    const [x, y] = [stressX(l, mpa), l[bar].y + 2];
    return [is(await pixelAt(page, x - 2, y), color), is(await pixelAt(page, x + 2, y), color)];
  };
  const heights = [0.1, 0.5, 0.9];
  const painted = (density: number) => Promise.all(heights.map((y) => paintedAt(page, l, density, y)));
  // Açılışın ormanı: ağaçlar yerinde, hiçbir yeri boyalı değil; çubuklar çizilmemiştir.
  expect(is(await pixelAt(page, ...place(l, forest(1000, l.span)[0]!)), gray)).toBe(true);
  expect(await painted(1000)).toEqual([false, false, false]);
  expect([await ends('stress', 150, orange), await ends('strength', 366.9, green)]).toEqual([[false, false], [false, false]]);

  await predictOn(page, DISLOKASYON);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, DISLOKASYON)).toHaveValue('1');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(["1 mm³'te 1 km", 'ip geçer', 'σ = 150 MPa', 'σ_akma = 35,8 MPa']));
  expect(await tableOf(page)).toEqual(['35,8 MPa', 'geçer', '1000 nm', '%0,76']);
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(END, solve(END), false));
  expect(await painted(1)).toEqual([true, true, true]);
  // İp pencerenin tepesindedir; dayanım çubuğu 35,8 MPa'da biter, gerilme çubuğu 150 MPa'da.
  expect(is(await pixelAt(page, l.pane.x + l.pane.w * 0.3, place(l, [0, 0.99])[1]), pink)).toBe(true);
  expect([await ends('stress', 150, orange), await ends('strength', 35.8, green)]).toEqual([[true, false], [true, false]]);

  const key = await page.locator('.legend[data-sim-key] li').evaluateAll((items) => items.map((item) => [item.textContent ?? '', getComputedStyle(item.querySelector('.swatch')!).backgroundColor]));
  expect(key.map(([text]) => squash(text!))).toEqual(LEGEND.map(({ text }) => squash(text)));
  const css = (color: readonly number[]) => `rgb(${color.join(', ')})`;
  expect([0, 2, 4, 5].map((i) => key[i]![1])).toEqual([pink, gray, orange, green].map(css));
  // Boyalı yer ile iz, ipin renginin soluk hâlleridir.
  expect([1, 3].map((i) => key[i]![1]!.match(/[\d.]+/g)!.map(Number).map((value, c) => (c < 3 ? Math.round(value * 255) : value)))).toEqual([[...pink, 0.24], [...pink, 0.4]]);

  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.clock.install();
  await page.clock.runFor(3000);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);

  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, DISLOKASYON)).toHaveValue('1000');
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['ip durur', 'σ_akma = 366,9 MPa']));
  expect(await painted(1000)).toEqual([false, false, false]);
  expect(await ends('strength', 366.9, green)).toEqual([true, false]);
});
