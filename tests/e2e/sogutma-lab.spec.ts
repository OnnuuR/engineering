import { expect, test, type Page } from './support/test';
import { computeLayout, intakeArrow, outletArrow, tempY, workArrow } from '@/components/sims/refrigeration/geometry';
import { collisions } from '@/components/sims/refrigeration/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/refrigeration/text';
import { refrigerationSim, type RefrigerationParams } from '@/lib/sim/refrigeration.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { SOGUTMA } from './support/pages/buhar-sikistirmali-sogutma';
import { applyWideText } from './support/wide-text';

/**
 * Isı asansörünün yalnızca tarayıcıda görülen yanları. Durakların yeri, okların yönü ve kalınlığı birim testlerindedir
 * (`tests/unit/refrigeration-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const solve = (state: RefrigerationParams) => refrigerationSim.solve({ ...state });
const rowsOf = (state: RefrigerationParams) => readoutRows(solve(state), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const END: RefrigerationParams = { ty: 35, tb: -10, eta: 70 };

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, katlara, duraklara ve oklara binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, SOGUTMA);
  // Gösteri sonu, en kısa oklar, en uzun yol ve en kalın iş, en alçak duraklar.
  const states: RefrigerationParams[] = [END, { ty: 30, tb: 0, eta: 100 }, { ty: 60, tb: -30, eta: 70 }, { ty: 30, tb: -30, eta: 70 }];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      for (const [index, id] of (['ty', 'tb', 'eta'] as const).entries()) await slider(page, SOGUTMA, index).fill(String(state[id]));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      await canvas(page).scrollIntoViewIfNeeded();
      const [cop, , ql, w, qh] = rowsOf(state);
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`COP = Q_L / W = ${cop}`, 'kompresör', 'W']));
      const frame = await recordedFrame(page);
      const texts = frame.texts.map(({ text }) => squash(text));
      // Toplam satırı: simgeler sığmazsa düşer, sayılar kalır.
      const sum = texts.slice(texts.indexOf('+') - 1, texts.indexOf('=') + 2).map((text) => text.replace(/^(?:Q_L|W|Q_H) /, ''));
      expect(sum, where).toEqual([ql, '+', w, '=', qh]);
      expect(texts, where).toEqual(expect.arrayContaining([`buharlaştırıcı ${squash(refrigerationSimText(state.tb))}`, `kondenser ${state.ty} °C`]));
      const { width, height } = await sizeOf(page);
      expect(collisions(computeLayout(width, height), sceneState(solve(state), false), frame.texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: duraklar fareyle, kompresör klavyeyle; özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, SOGUTMA);
  const [ty, tb, eta] = [0, 1, 2].map((index) => slider(page, SOGUTMA, index)) as [ReturnType<typeof slider>, ReturnType<typeof slider>, ReturnType<typeof slider>];
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: typeof ty, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (n: number) => box.x + 8 + ((n - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // Üst durak tek başına yetmez; alt durak da yükselince yol iki ucundan kısalır.
  await drag(ty, 30);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(tb, 0);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Alt durak dibe iner: aynı kompresör görevi bitirmez, daha verimlisi bitirir.
  await tb.focus();
  await page.keyboard.press('Home');
  await expect(tb).toHaveValue('-30');
  await expect(tb).toHaveAttribute('aria-valuetext', /^sıfırın altında 30\s°C$/);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await eta.focus();
  await page.keyboard.press('End');
  await expect(eta).toHaveValue('100');
  await expect(taskState(page, 1)).toHaveText('✓');
  const state: RefrigerationParams = { ty: Number(await ty.inputValue()), tb: -30, eta: 100 };
  await expect.poll(() => tableOf(page)).toEqual(rowsOf(state));
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solve(state), false));
});

test('kilitli kapıda akışkan, ok ve değer yok; açılınca gösteri sonu durağan bir karedir, oklar yönlerinde ve lejantın renklerindedir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(SOGUTMA.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(async () => (await drawn(page)).join('|')).toMatch(/^°C\|−30\|0\|30\|60\|dolabın içi(?: |\|)4 °C\|mutfak 25 °C$/);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Akışkanın yolu tahminden sonra çizilir\.$/);
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d|ısın/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  const scene = sceneState(solve(END), false);
  const [intake, work, outlet] = [intakeArrow(l, scene), workArrow(l, scene), outletArrow(l, scene)];
  type Rgb = [number, number, number];
  const rgbAt = async (x: number, y: number): Promise<Rgb> => (await readPixels(page, x, y, 1, 1))[0]!.slice(0, 3) as Rgb;
  /** Yalnızca modelin verdiği yerler okunur; okların içindeki simgelerden uzakta, gövdenin kenarında. */
  const spots = {
    heat: [intake.left + 4, intake.from + 6], work: [work.tip[0], (work.from + work.tip[1]) / 2], load: [outlet.left + 4, outlet.from + 6], added: [outlet.right - 4, outlet.from + 6],
    cold: [l.evaporator.left + 20, tempY(l, END.tb) + 6], hot: [l.condenser.right - 20, tempY(l, END.ty) - 6],
  } as const;
  const lit = ([r, g, b]: Rgb) => Math.max(r, g, b) > 80;
  for (const [name, [x, y]] of Object.entries(spots)) expect(lit(await rgbAt(x, y)), `kilitliyken ${name}`).toBe(false);

  await predictOn(page, SOGUTMA);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, SOGUTMA)).toHaveValue('35');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['kondenser 35 °C', 'buharlaştırıcı −10 °C', 'Q_L', 'Q_H', 'COP = Q_L / W = 3,25']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  const swatch = async (name: string): Promise<Rgb> =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as Rgb;
  const near = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 12;
  const colors = { heat: await swatch('heat'), work: await swatch('work'), cold: await swatch('cold'), hot: await swatch('hot') };
  for (const [name, color] of [['heat', colors.heat], ['work', colors.work], ['load', colors.heat], ['added', colors.work], ['cold', colors.cold], ['hot', colors.hot]] as const) {
    const [x, y] = spots[name];
    expect(near(await rgbAt(x, y), color), `${name}: lejantın rengi`).toBe(true);
  }
  // Ok başı gövdeden geniştir: gövdenin hemen dışı yalnızca ucun yakınında boyalıdır. Isı aşağı, iş yukarı.
  for (const [name, arrow, color] of [['alınan ısı', intake, colors.heat], ['iş', work, colors.work], ['verilen ısı', outlet, colors.heat]] as const) {
    const x = arrow.left - 2;
    const toward = Math.sign(arrow.tip[1] - arrow.from);
    expect([near(await rgbAt(x, arrow.neck + toward), color), near(await rgbAt(x, arrow.from + 4 * toward), color)], name).toEqual([true, false]);
  }
  expect([intake.tip[1] > intake.from, work.tip[1] < work.from, outlet.tip[1] > outlet.from]).toEqual([true, true, true]);
  const still = await digestPixels(page, 0, 0, width, height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, width, height)).toBe(still);
});

/** Sıcaklığın tuvaldeki yazımı: gerçek eksi işaretiyle */
function refrigerationSimText(celsius: number): string {
  return `${String(celsius).replace('-', '−')} °C`;
}
