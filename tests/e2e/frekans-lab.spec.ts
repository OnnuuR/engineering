import { expect, test, type Page } from './support/test';
import { computeLayout, levelY, timeX } from '@/components/sims/freevib/geometry';
import { HOLD_SECONDS } from '@/components/sims/freevib/loop';
import { LEGEND } from '@/components/sims/freevib/renderer';
import { readoutRows, summaryText } from '@/components/sims/freevib/text';
import { freevibSim, type FreevibParams } from '@/lib/sim/freevib.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { DOGAL_FREKANS } from './support/pages/dogal-frekans';
import { applyWideText } from './support/wide-text';

/**
 * Serbest titreşim görünümünün yalnızca tarayıcıda görülen yanları. Eğrilerin kesişmesi, cetvelin boyu, ölçek ve
 * yazıların bütün aralıkta çakışmaması birim testlerindedir (`tests/unit/freevib-view.test.ts`); burada gerçek yazı
 * tipi, iki görev (hareket açık, fare ve klavye) ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const aSlider = (page: Page) => slider(page, DOGAL_FREKANS, 0);
const mSlider = (page: Page) => slider(page, DOGAL_FREKANS, 1);
const kSlider = (page: Page) => slider(page, DOGAL_FREKANS, 2);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solved = (state: FreevibParams) => freevibSim.solve({ ...state });
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const expected = (state: FreevibParams, locked = false) => readoutRows(solved(state), locked).flatMap((row) => row.values.map(squash));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, DOGAL_FREKANS);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of [{ a: 60, m: 2, k: 200 }, { a: 60, m: 1, k: 400 }, { a: 60, m: 4, k: 200 }, { a: 10, m: 4, k: 400 }]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await aSlider(page).fill(String(state.a));
      await mSlider(page).fill(String(state.m));
      await kSlider(page).fill(String(state.k));
      const cells = expected(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(cells);
      await canvas(page).scrollIntoViewIfNeeded();
      const [, , arrival, , , , , frequency, period, sag] = cells;
      const values = [`δ = ${sag}`, `T = ${period}`, `T/4 = ${arrival}`, `f_n = ${frequency}`];
      await expect.poll(async () => (await drawn(page)).filter((text) => text.includes('=')), { message: where }).toEqual(values);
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

test('kütleler tutulur, birlikte bırakılır ve duraklatılır; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır', async ({ page }) => {
  test.setTimeout(60_000);
  await recordCanvas(page);
  await openGateAfterDemoOf(page, DOGAL_FREKANS);
  await canvas(page).scrollIntoViewIfNeeded();
  expect(await drawn(page)).toContain('yavaş gösterim');
  /** Kütle numaralarının yüksekliği: kütleyle birlikte iner çıkar. */
  const heights = async () => {
    const { texts } = await recordedFrame(page);
    return ['1', '2'].map((name) => texts.find(({ text }) => text === name)!.top);
  };
  const size = await sizeOf(page);
  const { scale } = computeLayout(size.width, size.height);
  /** İkinci kütlenin birinciden ne kadar aşağıda olduğu [mm] */
  const gap = async () => { const [one, two] = await heights(); return (two! - one!) / scale; };
  // Hareket yarım turdayken (ikinci kütle yukarıda) ayar değişir: kütleler hemen yeniden çekilir ve tutulur. Sıradaki
  // tutma 2 s'den uzaktadır; kısa bekleme süresi, döngünün kendiliğinden başa dönmesini saymaz.
  await expect.poll(gap, { intervals: [20], timeout: 10_000 }).toBeLessThan(-30);
  await aSlider(page).fill('59');
  await expect.poll(async () => Math.abs((await gap()) - (59 - 20)), { intervals: [20], timeout: 1500 }).toBeLessThan(0.01);
  const held = await heights();
  await page.waitForTimeout((HOLD_SECONDS * 1000) / 4);
  expect(await heights()).toEqual(held);
  // Bırakılınca ikisi birlikte yükselir: aynı karede yollarının aynı oranındadırlar, dengeye birlikte varırlar.
  let rise = [0, 0];
  await expect
    .poll(async () => { rise = (await heights()).map((y, i) => (held[i]! - y) / scale); return rise[1]!; }, { intervals: [20], timeout: 10_000 })
    .toBeGreaterThan(60);
  expect(rise[0]! / rise[1]!).toBeCloseTo(20 / 59, 6);
  await page.getByRole('button', { name: 'Hareketi durdur' }).click();
  await page.waitForTimeout(100);
  const frozen = await heights();
  await page.waitForTimeout(300);
  expect(await heights()).toEqual(frozen);
  await page.getByRole('button', { name: 'Hareketi oynat' }).click();

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: ReturnType<typeof kSlider>, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(kSlider(page), 350);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await kSlider(page).fill('200');
  await drag(mSlider(page), 3.05);
  await expect(taskState(page, 1)).toHaveText('✓');
  // Özet durulunca okunur ve üç kontrolü de söyler.
  const state = { a: 59, m: Number(await mSlider(page).inputValue()), k: 200 };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solved(state), false));

  // Baştan: klavyeyle, açılış durumundan; hareket azaltılmışken gösteri beklenmez.
  await page.evaluate(() => localStorage.clear());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await openGateAfterDemoOf(page, DOGAL_FREKANS);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(aSlider(page)).toHaveValue('20');
  await kSlider(page).focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  await expect(kSlider(page)).toHaveValue('320');
  await expect(taskState(page, 0)).toHaveText('✓');
  await page.keyboard.press('Home');
  await expect(kSlider(page)).toHaveValue('200');
  await mSlider(page).focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
  await expect(mSlider(page)).toHaveValue('2.9');
  await expect(taskState(page, 1)).toHaveText('✓');
});

test('kilitli kapıda ikinci eğri, düğüm ve süre yok; kapıdan sonra gösteri sonu durağan karedir, iki eğri aynı yerden keser', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(DOGAL_FREKANS.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['1', '2', 'δ', 'δ = 98,1 mm', '0', '0,5', '1 s', '60', '0', '−60', 'x (mm)']);
  expect(await tableOf(page)).toEqual(expected({ a: 20, m: 2, k: 200 }, true));
  expect((await tableOf(page)).filter((value) => value !== '—')).toEqual(['20 mm', '20 mm', '98,1 mm']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Okumalar tahminden sonra görünür\.$/);

  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  const T = 2 * Math.PI * Math.sqrt(2 / 200);
  /** Noktanın 6 px'lik çevresinde bu renge yakın piksel sayısı */
  const near = async (x: number, y: number, [r, g, b]: readonly [number, number, number]) =>
    (await readPixels(page, x - 3, y - 3, 6, 6)).filter((p) => p[3] > 200 && Math.hypot(p[0] - r, p[1] - g, p[2] - b) < 40).length;
  const colorOf = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [second, node] = [await colorOf('second'), await colorOf('node')];
  /** İkinci eğrinin iki tepesi (yukarıda T/2'de, aşağıda T'de) ve üç düğüm */
  const peaks = () => Promise.all([near(timeX(l, T / 2), levelY(l, 60), second), near(timeX(l, T), levelY(l, -60), second)]);
  const nodes = () => Promise.all([1, 3, 5].map((n) => near(timeX(l, (n * T) / 4), l.eq, node)));
  expect([...(await peaks()), ...(await nodes())]).toEqual([0, 0, 0, 0, 0]);

  await predictOn(page, DOGAL_FREKANS);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(aSlider(page)).toHaveValue('60');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['T = 0,628 s', 'T/4 = 0,157 s', 'f_n = 1,59 Hz']));
  expect(await drawn(page)).not.toContain('yavaş gösterim');
  expect(await tableOf(page)).toEqual(expected({ a: 60, m: 2, k: 200 }));
  for (const count of [...(await peaks()), ...(await nodes())]) expect(count).toBeGreaterThan(8);
  // Ana etki: telefonda genliği 60 mm olan eğri en az 60 px yükselir.
  expect(l.eq - levelY(l, 60)).toBeGreaterThanOrEqual(60);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, width, height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, width, height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);
});
