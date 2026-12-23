import { expect, test, type Page } from './support/test';
import { REST_TIME, computeLayout, onCurve, separationAt, tuftsOf, type Point } from '@/components/sims/stall/geometry';
import { collisions, liftTip, obstaclesOf } from '@/components/sims/stall/labels';
import { LEGEND } from '@/components/sims/stall/renderer';
import { readoutRows, sceneState, summaryText } from '@/components/sims/stall/text';
import { stallSim, type StallParams } from '@/lib/sim/stall.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { islandsSettled, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { PERDOVITES } from './support/pages/perdovites';
import { applyWideText } from './support/wide-text';

/**
 * İplikli kanadın yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri bütün ızgarada birim
 * testlerindedir (`tests/unit/stall-view.test.ts`).
 */
const angle = (page: Page) => slider(page, PERDOVITES);
const speed = (page: Page) => slider(page, PERDOVITES, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solve = (state: StallParams) => stallSim.solve({ ...state });
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
/** Tablonun satırları: ad, simge (alt simge `_` ile) ve değer. İlki beklenen, ikincisi bileşenin yazdığıdır. */
const rowsOf = (state: StallParams, locked = false) =>
  readoutRows(solve(state), locked).map(({ label, symbol, sub, after, value }) => `${squash(`${label} ${symbol}${sub && `_${sub}`}${after}`)}: ${squash(value)}`);
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr').evaluateAll((rows) =>
    rows.map((row) => {
      const copy = row.cloneNode(true) as Element;
      for (const sub of copy.querySelectorAll('sub')) sub.prepend('_');
      return [...copy.children].map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()).join(': ');
    }),
  );
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

/** Gösteri sonu; ok yok; ok en uzun; en büyük açının iki ucu; ağırlığı en yavaş taşıyan durumlardan biri. */
const STATES: ReadonlyArray<StallParams> = [{ alpha: 12, v: 38 }, { alpha: 0, v: 30 }, { alpha: 15, v: 50 }, { alpha: 20, v: 50 }, { alpha: 20, v: 30 }, { alpha: 14, v: 36 }];

test('iplikli kanat 320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, kanada, ipliklere ve eğriye binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, PERDOVITES);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await angle(page).fill(String(state.alpha));
      await speed(page).fill(String(state.v));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      const cells = readoutRows(solve(state), false).map(({ value }) => squash(value));
      await canvas(page).scrollIntoViewIfNeeded();
      const said = [`taşıma ${cells[0]}`, `ağırlık ${cells[1]}`, `hücum açısı ${state.alpha}°`, 'kritik açı 15°', ...(state.alpha >= 15 ? [cells[4]!] : [])];
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(said));
      const size = await sizeOf(page);
      const l = computeLayout(size.width, size.height);
      const labels = (await recordedFrame(page)).texts.map((text) => ({ id: `"${text.text}"`, box: text }));
      expect(collisions(l, sceneState(state, solve(state), false), labels, obstaclesOf(l, state.alpha, [REST_TIME])), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iplikler çırpınır ve durdurulur; iki görev gösteri sonundan tamamlanır: açı fareyle, hız klavyeyle; özet ikisini de izler', async ({ page }) => {
  // Sahte saat: gösteri, çırpınma ve görevin bekleme süresi `runFor` ile yürür, makinenin hızına bağlı kalmaz.
  await page.clock.install();
  await page.goto(PERDOVITES.url);
  await islandsSettled(page);
  await page.clock.pauseAt(Date.now() + 60_000);
  await predictOn(page, PERDOVITES);
  await canvas(page).scrollIntoViewIfNeeded();
  // Çizimin göründüğünü gözlemci gerçek zamanda bildirir; gösteri ondan sonra sahte saatle oynar.
  await expect(async () => {
    await page.clock.runFor(1000);
    await expect(angle(page)).toHaveValue('12', { timeout: 250 });
  }).toPass();
  await expect.poll(() => tableOf(page)).toEqual(rowsOf({ alpha: 12, v: 38 }));
  await expect(canvas(page)).toHaveAttribute('aria-label', /on iplikten 1 tanesi ayakta.*ağırlık çizgisini geçiyor.*tepenin solunda/);

  const size = await sizeOf(page);
  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  /** Sahte saat bir süre yürüyünce kare değişti mi? */
  const moves = async () => {
    const before = await digest();
    await page.clock.runFor(200);
    return (await digest()) !== before;
  };
  expect(await moves()).toBe(true);
  await page.getByRole('button', { name: 'İplikleri durdur' }).click();
  await page.clock.runFor(100);
  expect(await moves()).toBe(false);
  await page.getByRole('button', { name: 'İplikleri oynat' }).click();
  await page.clock.runFor(100);
  expect(await moves()).toBe(true);

  /** Açı kaydırıcısının tutamacını fareyle hedef değerin yerine sürükler. */
  const drag = async (to: number) => {
    await angle(page).scrollIntoViewIfNeeded();
    const box = (await angle(page).boundingBox())!;
    const at = (value: number) => box.x + 8 + (value / 20) * (box.width - 16);
    const y = box.y + box.height / 2;
    await page.mouse.move(at(Number(await angle(page).inputValue())), y);
    await page.mouse.down();
    await page.mouse.move(at(to), y, { steps: 6 });
    await page.mouse.up();
    await expect(angle(page)).toHaveValue(String(to));
  };
  const says = async (state: StallParams) => {
    await page.clock.runFor(1000);
    await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solve(state), false));
  };
  // Yavaş uçuş: hız düşünce ok çizginin altında kalır, açı onu kritik açıya yakın yeniden yetiştirir.
  await speed(page).focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft');
  await expect(speed(page)).toHaveValue('36');
  await says({ alpha: 12, v: 36 });
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(14);
  await says({ alpha: 14, v: 36 });
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  // Hızlı uçuş tek başına perdövites değildir; onu açı getirir.
  await speed(page).focus();
  await page.keyboard.press('End');
  await expect(speed(page)).toHaveValue('50');
  await says({ alpha: 14, v: 50 });
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(17);
  await says({ alpha: 17, v: 50 });
  await expect(taskState(page, 1)).toHaveText('✓');
});

test('iplikli kanat: kilitli kapıda ok, eğri ve okumalar yok; gösteri sonu durağan bir karedir, renkler lejanttakidir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await recordCanvas(page);
  await page.goto(PERDOVITES.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(async () => (await drawn(page)).filter((text) => !text.endsWith('m/s'))).toEqual(['ağırlık 1000 N/m', 'hücum açısı 18°', 'Taşıma katsayısı', '0,5', '1,0', '0°', '5°', '10°', '15°', '20°']);
  expect(await tableOf(page)).toEqual(rowsOf({ alpha: 18, v: 38 }, true));
  await expect(canvas(page)).toHaveAttribute('aria-label', /burun 18° yukarı.*Okumalar tahminden sonra görünür\.$/);

  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  const colorOf = async (name: string): Promise<number[]> =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number);
  /** Verilen noktanın çevresindeki 4x4 pikselde lejant rengindeki piksel sayısı */
  const count = async ([x, y]: Point, name: string) => {
    const color = await colorOf(name);
    return (await readPixels(page, Math.round(x - 2), Math.round(y - 2), 4, 4)).filter((pixel) => pixel[3]! > 240 && color.every((part, i) => Math.abs(part - pixel[i]!) < 24)).length;
  };
  /** İpliğin ortası; `index` burundan sayılır */
  const strand = (alpha: number, index: number): Point => tuftsOf(l, alpha, REST_TIME)[index]!.points[6]!;
  const shaft: Point = [l.pivot[0], (l.pivot[1] - 0.09 * l.chord + liftTip(l, solve({ alpha: 12, v: 38 }).lift as number)) / 2];
  const wind: Point = [l.wind.x + 12, l.wind.y];
  // Kilitliyken açılıştaki iplikler ve hava oku çizilidir; taşıma oku ve eğri yoktur.
  expect(await count(strand(18, 0), 'lying')).toBeGreaterThan(3);
  expect(await count(strand(18, 5), 'raised')).toBeGreaterThan(3);
  expect(await count(wind, 'wind')).toBeGreaterThan(3);
  expect([await count(shaft, 'lift'), await count(onCurve(l, 8), 'lift'), await count(onCurve(l, 18), 'lift')]).toEqual([0, 0, 0]);

  await predictOn(page, PERDOVITES);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(angle(page)).toHaveValue('12');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['taşıma 1076 N/m', 'hücum açısı 12°', 'kritik açı 15°']));
  // Burun indi: altıncı iplik artık yatıktır, yalnızca firar kenarındaki ayaktadır.
  for (const [name, at] of [['lying', strand(12, 0)], ['lying', strand(12, 5)], ['raised', strand(12, 9)], ['point', separationAt(l, 12)], ['lift', shaft], ['lift', onCurve(l, 8)], ['lift', onCurve(l, 12)], ['wind', wind]] as const)
    expect(await count(at, name), `${name} ${at.map(Math.round).join(', ')}`).toBeGreaterThan(3);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => text));
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.clock.runFor(1000);
  expect(await digest()).toBe(still);
  await expect(page.getByRole('button', { name: /İplikleri/ })).toHaveCount(0);
});
