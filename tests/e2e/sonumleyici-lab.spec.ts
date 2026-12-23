import { expect, test, type Page } from './support/test';
import { ARROW_REACH, STILL_ANGLE, computeLayout, curveOf, frequencyX, leanAt, momentAt, ratioY, type Layout } from '@/components/sims/tmd/geometry';
import { LEGEND, readoutRows, summaryText } from '@/components/sims/tmd/text';
import type { Link } from '@/lib/physics/tmd';
import { tmdSim, type TmdParams } from '@/lib/sim/tmd.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { AYARLI_KUTLE, chooseLink } from './support/pages/ayarli-kutle-sonumleyici';
import { applyWideText } from './support/wide-text';

/**
 * Sönümleyicili kule görünümünün yalnızca tarayıcıda görülen yanları. Kulenin, bloğun, okların, bantların ve eğrilerin
 * yeri ile yönü, bütün durumlardaki çakışmalar birim testlerindedir (`tests/unit/tmd-view.test.ts`); burada gerçek yazı
 * tipi, hareketin yönü, eğrinin ayarı izlemesi, iki görev (fare ve klavye) ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const fSlider = (page: Page) => slider(page, AYARLI_KUTLE, 0);
const rSlider = (page: Page) => slider(page, AYARLI_KUTLE, 1);
const LINK_NAMES = { none: 'Yok', locked: 'Kilitli', free: 'Serbest' } as const;
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const at = (link: Link, f = 0.98, r = 1): TmdParams => ({ link, f, r });
const solve = (state: TmdParams) => tmdSim.solve({ ...state });
const expected = (state: TmdParams, locked = false) => readoutRows(solve(state), state.link, locked).map((row) => squash(row.value));
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page): Promise<Layout> => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};
type Rgb = readonly [number, number, number];
type Point = readonly [x: number, y: number];
const colorOf = async (page: Page, name: string): Promise<Rgb> =>
  (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as unknown as Rgb;
/** Modelin verdiği noktanın 4 px'lik çevresinde, verilen renge yakın pikseller */
const near = async (page: Page, [x, y]: Point, [r, g, b]: Rgb) =>
  (await readPixels(page, x - 2, y - 2, 4, 4)).filter((p) => p[3] > 200 && Math.hypot(p[0] - r, p[1] - g, p[2] - b) < 40).length;
/**
 * Art arda çizilen karelerde rüzgâr okunun boyu (F₀ katı) ve tepenin yeri (genlik oranının birimiyle), sağa artı. İkisi aynı
 * karenin iki satırından okunur: tepe katının üst kenarında mavi yalnızca kattır, okun satırında pembe yalnızca oktur.
 */
async function framesOf(page: Page, l: Layout, count: number): Promise<Array<readonly [wind: number, tower: number]>> {
  const reach = ARROW_REACH * l.unit;
  const rows = [{ y: l.cap.top + 1, rgb: await colorOf(page, 'tower') }, { y: l.force.wind, rgb: await colorOf(page, 'wind') }];
  const middles = await canvas(page).evaluate(
    (el, { rows, left, width, count }) =>
      new Promise<number[][]>((resolve) => {
        const surface = el as HTMLCanvasElement;
        const k = surface.width / surface.clientWidth;
        const from = Math.round(left * k);
        const frames: number[][] = [];
        const read = () => {
          frames.push(
            rows.map(({ y, rgb: [r, g, b] }) => {
              const { data } = surface.getContext('2d')!.getImageData(from, Math.round(y * k), Math.round(width * k), 1);
              const found = Array.from({ length: data.length / 4 }, (_, i) => i).filter((i) => Math.hypot(data[4 * i]! - r, data[4 * i + 1]! - g, data[4 * i + 2]! - b) < 40);
              return (from + 0.5 + found.reduce((sum, i) => sum + i, 0) / found.length) / k;
            }),
          );
          if (frames.length < count) requestAnimationFrame(read);
          else resolve(frames);
        };
        requestAnimationFrame(read);
      }),
    { rows, left: l.cx - reach, width: 2 * reach, count },
  );
  return middles.map(([cap, arrow]) => {
    const tower = cap! - l.cx;
    // Okun kuyruğu kulenin eksenindedir, ortası boyunun yarısındadır; boyu sıfıra yakınken ok çizilmez.
    return [Number.isNaN(arrow) ? 0 : (2 * (arrow! - l.cx - tower * leanAt(l, l.force.wind))) / l.force.full, tower / l.unit] as const;
  });
}

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, AYARLI_KUTLE);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of [at('free', 0.98, 1), at('free', 1.14, 0.97), at('free', 0.88, 1.02), at('locked', 0.88, 0.99), at('none', 0.88, 1)]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await chooseLink(page, LINK_NAMES[state.link]);
      await fSlider(page).fill(String(state.f));
      await rSlider(page).fill(String(state.r));
      const cells = expected(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(cells);
      await canvas(page).scrollIntoViewIfNeeded();
      const [tower, bare, block] = cells;
      const names = state.link === 'none' ? ['kule', 'bloksuz', 'rüzgâr'] : ['kule', 'bloksuz', 'rüzgâr', 'çekiş', `blok ${block}`];
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([tower, bare, ...names]));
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

test('blok salınır ve duraklatılır; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır', async ({ page }) => {
  test.setTimeout(60_000);
  await openGateAfterDemoOf(page, AYARLI_KUTLE);
  await canvas(page).scrollIntoViewIfNeeded();
  const l = await layoutOf(page);
  const scene = () => digestPixels(page, 0, 0, 2 * l.cx, l.ground);
  const first = await scene();
  await expect.poll(scene).not.toBe(first);
  await page.getByRole('button', { name: 'Hareketi durdur' }).click();
  await page.waitForTimeout(100);
  const frozen = await scene();
  await page.waitForTimeout(300);
  expect(await scene()).toBe(frozen);
  await page.getByRole('button', { name: 'Hareketi oynat' }).click();
  // Kule rüzgârın gerisindedir: F ∝ cos θ, x ∝ cos(θ − φ) ise F₁x₂ − F₂x₁ ∝ sin φ·sin(θ₂ − θ₁). Zaman ters aksaydı eksi olurdu.
  // Beş kare en çok çeyrek turdur (kare süresi 0,1 s ile sınırlı).
  const frames = await framesOf(page, l, 30);
  const turning = frames.slice(5).map(([wind, tower], i) => frames[i]![0] * tower - wind * frames[i]![1]);
  expect(turning.reduce((sum, value) => sum + value, 0) / turning.length).toBeGreaterThan(0.5);

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: ReturnType<typeof fSlider>, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(rSlider(page), 0.935);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await rSlider(page).fill('1');
  await drag(fSlider(page), 1.18);
  await expect(taskState(page, 1)).toHaveText('✓');
  // Özet durulunca okunur ve üç kontrolü de söyler.
  const f = Number(await fSlider(page).inputValue());
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solve(at('free', f)), at('free', f), false));
  // Eğri ayarı izler: tepesi modelin verdiği yerdedir, ayarlı blokta o noktadan geçmez.
  const [blue, top] = [await colorOf(page, 'tower'), curveOf(l, at('free', f)).reduce((a, b) => (b[1] < a[1] ? b : a))];
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => near(page, top, blue)).toBeGreaterThanOrEqual(4);
  await fSlider(page).fill('0.98');
  await expect.poll(() => near(page, top, blue)).toBe(0);
  await fSlider(page).fill(String(f));
  await chooseLink(page, 'Kilitli');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solve(at('locked', f)), at('locked', f), false));

  // Baştan: klavyeyle, açılış durumundan; hareket azaltılmışken gösteri beklenmez.
  await page.evaluate(() => localStorage.clear());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await openGateAfterDemoOf(page, AYARLI_KUTLE);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(fSlider(page)).toHaveValue('0.8');
  const press = async (key: 'ArrowRight' | 'ArrowLeft', times: number) => {
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  await fSlider(page).focus();
  await press('ArrowRight', 9);
  await expect(fSlider(page)).toHaveValue('0.98');
  await rSlider(page).focus();
  await press('ArrowLeft', 4);
  await expect(rSlider(page)).toHaveValue('0.96');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await press('ArrowLeft', 1);
  await expect(taskState(page, 0)).toHaveText('✓');
  await press('ArrowRight', 5);
  await fSlider(page).focus();
  await press('ArrowRight', 7);
  await expect(fSlider(page)).toHaveValue('1.12');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await press('ArrowRight', 1);
  await expect(taskState(page, 1)).toHaveText('✓');
});

test('kilitli kapıda bant, ok, eğri ve sayı yok; açılınca gösteri sonu durağan karedir: rüzgâr sağa, çekiş sola', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(AYARLI_KUTLE.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(async () => (await drawn(page)).sort()).toEqual(
    ['kulenin genlik oranı M₁', '0', '10', '20', '0,8', '0,9', '1,0', '1,1', '1,2', 'frekans oranı r', 'kule', 'yay', 'sönüm', 'blok'].sort(),
  );
  expect(await tableOf(page)).toEqual(expected(at('free', 0.8), true));
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /^Yandan görünen ince bir kule.*okumalar tahminden sonra görünür\.$/);

  const l = await layoutOf(page);
  const [blue, orange, gray, pink] = [await colorOf(page, 'tower'), await colorOf(page, 'block'), await colorOf(page, 'bare'), await colorOf(page, 'wind')];

  // Gösteri sonunun durağan anı: kule az sağda, blok solun ucuna yakın.
  const moment = momentAt(at('free'), STILL_ANGLE);
  const block: Point = [l.cx + moment.block! * l.unit, l.block.top + l.block.h / 2];
  const cap: Point = [l.cx + moment.tower * l.unit, l.cap.top + l.cap.h / 2];
  const windArrow: Point = [l.cx + moment.tower * l.unit + 0.6 * moment.wind * l.force.full, l.force.wind];
  const pullArrow: Point = [l.cx + moment.tower * l.unit + 0.6 * moment.pull * l.force.full, l.force.pull];
  // Eğrinin iki tepesi ve bloksuz kulenin tepeye yakın yamacı, kılavuz çizgilerinden uzakta
  const on = (link: Link, r: number): Point => curveOf(l, at(link))[Math.round((r - 0.8) / 0.002)]!;
  const spots = () =>
    Promise.all([near(page, block, orange), near(page, windArrow, pink), near(page, pullArrow, orange), near(page, on('free', 0.93), blue), near(page, on('free', 1.046), blue), near(page, on('none', 0.982), gray)]);
  expect(await spots()).toEqual([0, 0, 0, 0, 0, 0]);
  // Kilitliyken blok rayın ortasında, tepe katı eksendedir.
  expect(await near(page, [l.cx, block[1]], orange)).toBeGreaterThan(8);
  expect(await near(page, [l.cx, cap[1]], blue)).toBeGreaterThan(8);

  await predictOn(page, AYARLI_KUTLE);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(fSlider(page)).toHaveValue('0.98');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['blok 36,9', '6,6', '25,0', 'rüzgâr', 'çekiş']));
  expect(await tableOf(page)).toEqual(expected(at('free')));
  // Rüzgâr oku sağda, çekiş oku solda ve bloğun yanındadır; renkler lejantınkidir.
  expect([windArrow[0] > cap[0] + 15, pullArrow[0] < cap[0] - 10, block[0] < l.cx - 60]).toEqual([true, true, true]);
  for (const pixels of await spots()) expect(pixels).toBeGreaterThanOrEqual(4);
  expect(await near(page, cap, blue)).toBeGreaterThan(8);
  expect(await near(page, [frequencyX(l.plot, 1), ratioY(l.plot, solve(at('free')).tower as number)], blue)).toBeGreaterThan(8);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // Hazır ayar kilitli bloğu getirir: blok kulenin üstündedir, hiçbir görev tamamlanmaz.
  await page.locator('.controls').getByRole('button', { name: 'Blok kilitli', exact: true }).click();
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['blok 22,4', '22,4', '25,0']));
  const locked = momentAt(at('locked'), STILL_ANGLE);
  expect(await near(page, [l.cx + locked.block! * l.unit, block[1]], orange)).toBeGreaterThan(8);
  expect(await near(page, [l.cx + locked.tower * l.unit, cap[1]], blue)).toBeGreaterThan(8);
  await expect(page.locator('.challenges .state', { hasText: '✓' })).toHaveCount(0);
});
