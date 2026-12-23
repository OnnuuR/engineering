import { expect, test, type Page } from './support/test';
import type { Measure } from '@/components/sims/shared/canvas';
import { barArrow, computeLayout, place, reactionArrow, zoomFrame, type Layout, type Px } from '@/components/sims/truss/geometry';
import { LEGEND, readoutRows, summaryText } from '@/components/sims/truss/text';
import { cutAt, findForce, type BarKind } from '@/lib/physics/truss';
import { trussSim, type TrussParams } from '@/lib/sim/truss.sim';
import { dejavuMeasure } from '../unit/support/text-measure';
import { clashesOf, drawTruss } from '../unit/support/truss-scene';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { KAFES, pickBar, readings } from './support/pages/kafes-kesim-yontemi';
import { applyWideText } from './support/wide-text';

/**
 * Kafes köprü görünümünün yalnızca tarayıcıda görülen yanları. Okların yönü, boyu ve rengi, raptiyenin yeri, denklem ve
 * bütün durumlardaki çakışmalar birim testlerindedir (`tests/unit/truss-view.test.ts`); burada gerçek yazı tipi, kayan
 * kesim ile iki görev (fare ve klavye) ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const cutSlider = (page: Page) => slider(page, KAFES, 0);
const loadSlider = (page: Page) => slider(page, KAFES, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const NAMES = { top: 'Üst başlık', diagonal: 'Çapraz', bottom: 'Alt başlık' } as const satisfies Record<BarKind, string>;
const solve = (p: TrussParams) => trussSim.solve({ ...p });
const expected = (p: TrussParams) => readoutRows(solve(p), false).map((row) => squash(row.value));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const layoutOf = async (page: Page): Promise<Layout> => {
  const { width, height } = await sizeOf(page);
  return computeLayout(width, height);
};
const reach = async (page: Page, p: TrussParams) => {
  await pickBar(page, NAMES[p.seek]);
  await loadSlider(page).fill(String(p.a));
  await cutSlider(page).fill(String(p.cut));
};

type Rgb = readonly [number, number, number];
/** Lejanttaki renk anahtarının rengi */
const keyColor = async (page: Page, swatch: string) =>
  (await page.locator(`.legend .swatch--${swatch}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as unknown as Rgb;
/** Noktanın 4 px'lik çevresinde, verilen renge yakın pikseller */
const near = async (page: Page, [x, y]: Px, [r, g, b]: Rgb) => (await readPixels(page, x - 2, y - 2, 4, 4)).filter((p) => p[3] > 200 && Math.hypot(p[0] - r, p[1] - g, p[2] - b) < 40).length;
/** Aranan çubuğun okunun kesik uca `share` oranındaki yeri: 0 kesik uç, 1 uzak uç */
const alongPull = (l: Layout, p: TrussParams, share: number): Px => {
  const x = cutAt(p.cut);
  const { tail, tip } = barArrow(zoomFrame(l, x), x, findForce(x, p.a, p.seek));
  const [from, to] = findForce(x, p.a, p.seek).force > 0 ? [tail, tip] : [tip, tail];
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
};

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, KAFES);
  const states: TrussParams[] = [
    { cut: 4, seek: 'diagonal', a: 6 }, { cut: 7, seek: 'bottom', a: 3 }, { cut: 4, seek: 'top', a: 6 }, { cut: 7, seek: 'diagonal', a: 9 }, { cut: 5, seek: 'bottom', a: 6 }, { cut: 2, seek: 'top', a: 3 },
  ];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const p of states) {
      const where = `${JSON.stringify(p)}${spacing ? ', geniş aralık' : ''}`;
      await reach(page, p);
      const cells = expected(p);
      await expect.poll(() => readings(page), { message: where }).toEqual(cells);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`N = ${cells[3]}`, cells[0], '24 kN']));
      const { texts } = await recordedFrame(page);
      const size = await sizeOf(page);
      // Engeller aynı durumun çizim kaydından, yazıların kutuları tarayıcının yazı tipinden gelir.
      const widths = new Map(texts.map(({ text, left, right }) => [text, right - left]));
      const measure: Measure = (text, px, weight) => widths.get(text) ?? dejavuMeasure(text, px, weight);
      expect(clashesOf(drawTruss(p, { ...size, measure }), texts), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('kesim kayarak gider; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; ekran okuyucu özeti izler', async ({ page }) => {
  await openGateAfterDemoOf(page, KAFES);
  await expect.poll(() => readings(page)).toEqual(['12 kN', '12 kN', 'raptiye yok', '15 kN', 'çekme']);
  await canvas(page).scrollIntoViewIfNeeded();
  const l = await layoutOf(page);
  /** Üstteki köprüde kesim çizgisinin yeri [m], üst başlığın hemen üstündeki piksel satırından; orada yazı yoktur */
  const cutLine = { y: l.over.base - 2 * l.over.scale - 6, left: l.over.left, scale: l.over.scale };
  const glide = (to: number) =>
    cutSlider(page).evaluate(
      async (input, { value, line }) => {
        const surface = document.querySelector('.stage canvas') as HTMLCanvasElement;
        const k = surface.width / surface.clientWidth;
        const seen: number[] = [];
        const read = () => {
          const { data, width } = surface.getContext('2d')!.getImageData(0, Math.round(line.y * k), surface.width, 1);
          for (let i = 0; i < width; i++) if (data[4 * i]! > 200 && data[4 * i + 1]! > 150 && data[4 * i + 2]! < 90) return seen.push(((i + 1) / k - line.left) / line.scale);
          return 0;
        };
        read();
        (input as HTMLInputElement).value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        const start = performance.now();
        while (performance.now() - start < 2000) {
          await new Promise(requestAnimationFrame);
          read();
        }
        return seen;
      },
      { value: String(to), line: cutLine },
    );
  // Uçtan uca 7,5 m: yavaş makine kare atlasa da arada en az bir kare görülür.
  await expect.poll(async () => (await glide(7)).at(-1)).toBeCloseTo(9.75, 1);
  const seen = await glide(2);
  expect(seen[0]).toBeCloseTo(9.75, 1);
  expect(seen.at(-1)).toBeCloseTo(2.25, 1);
  expect(seen.filter((x) => x > 2.5 && x < 9.5).length, 'kesim atlamaz, arayı kayar').toBeGreaterThan(0);

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: ReturnType<typeof cutSlider>, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
  };
  await page.locator('.controls .segment', { hasText: 'Alt başlık' }).click();
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(cutSlider(page), 5);
  await expect(cutSlider(page)).toHaveValue('5');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await page.locator('.controls .segment', { hasText: 'Üst başlık' }).click();
  await drag(cutSlider(page), 7);
  await drag(loadSlider(page), 9);
  await expect(loadSlider(page)).toHaveValue('9');
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect.poll(() => readings(page)).toEqual(expected({ cut: 7, seek: 'top', a: 9 }));
  const end: TrussParams = { cut: 7, seek: 'top', a: 9 };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(end, solve(end), false));

  // Baştan: klavyeyle, açılış durumundan; hareket azaltılmışken gösteri beklenmez.
  await page.evaluate(() => localStorage.clear());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await openGateAfterDemoOf(page, KAFES);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(cutSlider(page)).toHaveValue('2');
  await page.getByRole('radio', { name: 'Çapraz', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Alt başlık', exact: true })).toBeChecked();
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await cutSlider(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(cutSlider(page)).toHaveValue('3');
  await expect(taskState(page, 0)).toHaveText('✓');
  await page.getByRole('radio', { name: 'Alt başlık', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Üst başlık', exact: true })).toBeChecked();
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await loadSlider(page).focus();
  await page.keyboard.press('Home');
  await expect(loadSlider(page)).toHaveAttribute('aria-valuetext', /^sol mesnetten 3\sm uzakta$/);
  await expect(taskState(page, 1)).toHaveText('✓');
});

test('kilitli kapıda köprü bütündür, kuvvet yazmaz; açılınca gösteri sonu durağan karedir, okların ve raptiyenin rengi lejanttakidir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(KAFES.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['A', 'B', '12 kN', '12 kN', '24 kN', '3 m', '3 m', '3 m', '3 m', '2 m']);
  expect(await readings(page)).toEqual(['12 kN', '—', '—', '—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /^İki ucundan mesnetli.*Kesim ve çubuk kuvvetleri tahminden sonra çizilir\.$/);

  const l = await layoutOf(page);
  const [orange, blue, pink, yellow, white] = [await keyColor(page, 'tension'), await keyColor(page, 'compression'), await keyColor(page, 'pin'), await keyColor(page, 'cut'), await keyColor(page, 'external')];
  const end: TrussParams = { cut: 4, seek: 'diagonal', a: 6 };
  /** Gösteri sonundaki çapraz okunun gövdesi ve kesim çizgisinin üstteki köprünün üstünde kalan ucu */
  const arrow = () => near(page, alongPull(l, end, 0.35), orange);
  const line = () => near(page, [place(l.over, { x: cutAt(4), y: 0 })[0], l.over.base - 2 * l.over.scale - 6], yellow);
  expect([await arrow(), await line()]).toEqual([0, 0]);

  await predictOn(page, KAFES);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(cutSlider(page)).toHaveValue('4');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['15 kN çekme', 'düşeyi 12 kN', 'Düşey denge', '12 − N × 0,8 = 0', 'N = 15 kN']));
  expect(await readings(page)).toEqual(expected(end));
  expect(await arrow()).toBeGreaterThan(8);
  expect(await line()).toBeGreaterThanOrEqual(4);
  // Sol tepkinin oku: 12 kN, mesnedin altında yukarı bakar; ucu üstte geniştir.
  const reaction = reactionArrow(l.over, 0, 12);
  expect(await near(page, [reaction.tip[0], reaction.tip[1] + 7], white)).toBeGreaterThan(8);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => text));
  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // Üst başlık aranınca ok mavidir ve ucu kesik uçtadır: başı kesimin yanında geniş, uzak ucunda dardır. Raptiye düğümdedir.
  await page.locator('.controls').getByRole('button', { name: 'Yük ortada, üst başlığı ara', exact: true }).click();
  const top: TrussParams = { cut: 4, seek: 'top', a: 6 };
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['Raptiyeye göre moment', '−N × 2 − 12 × 6 = 0', 'N = −36 kN', '6 m']));
  const [headX, y] = alongPull(l, top, 0.1);
  const [tailX] = alongPull(l, top, 0.95);
  expect(await near(page, [headX, y], blue)).toBeGreaterThan(8);
  expect(await near(page, [headX, y - 4], blue), 'ok ucu kesimin yanında').toBeGreaterThan(0);
  expect(await near(page, [tailX, y - 5.5], blue), 'uzak uçta yalnızca gövde').toBe(0);
  const x = cutAt(4);
  // Raptiye, alt başlık ile kesilen çaprazın düğümünde: sol mesnetten 6 m uzakta, altta. Başının kenarından okunur.
  const [pinX, pinY] = place(zoomFrame(l, x), { x: 6, y: 0 });
  expect(await near(page, [pinX + 6, pinY + 1], pink)).toBeGreaterThan(4);
  expect(await near(page, [pinX - 12, pinY - 12], pink)).toBe(0);
  // Hazır gelen durum görevi bitirmez.
  await expect(page.locator('.challenges .state', { hasText: '✓' })).toHaveCount(0);
});
