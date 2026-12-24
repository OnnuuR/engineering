import { expect, test, type Page } from './support/test';
import { FAILURE_ORDER, centerOf, computeLayout, rulerX } from '@/components/sims/bearinglife/geometry';
import { BALLS, LEGEND } from '@/components/sims/bearinglife/renderer';
import { readoutRows, stageLabel, summaryText } from '@/components/sims/bearinglife/text';
import { bearinglifeSim, type BearinglifeParams } from '@/lib/sim/bearinglife.sim';
import { symbolText } from '@/lib/symbols';
import { canvas, digestPixels, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { BEARING, setBearing } from './support/pages/rulman-omru-l10';
import { asWritten, written } from './support/symbols';
import { applyWideText } from './support/wide-text';

/**
 * Rulman panosunun yalnızca tarayıcıda görülen yanları. Çarpıların sayısı ve yeri, bayrak ile imlecin ölçeği, yazıların
 * bütün ızgarada çakışmaması ve kilit birim testlerindedir (`tests/unit/bearinglife-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solve = (state: BearinglifeParams) => bearinglifeSim.solve({ ...state });
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const rowsOf = (state: BearinglifeParams) => readoutRows(solve(state), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const END: BearinglifeParams = { load: 5, speed: 1440, elapsed: 20_000 };
/** Fikstürdeki sırayla */
const [LOAD, SPEED, ELAPSED] = [0, 1, 2];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, BEARING);
  // Cetvele sığmayan en uzun L₁₀, sağ kenardaki bayrak ve imleç, sol kenardakiler, başlangıç anı ve gösteri sonu.
  const states: BearinglifeParams[] = [
    { load: 2, speed: 600, elapsed: 30_000 }, { load: 2.2, speed: 1440, elapsed: 29_500 }, { load: 10, speed: 3000, elapsed: 500 },
    { load: 10, speed: 3000, elapsed: 30_000 }, { load: 2.5, speed: 1440, elapsed: 0 }, END,
  ];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await setBearing(page, state.load, state.speed, state.elapsed);
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const live = [`yorulmuş ${rows[4]}`, `çalışan ${100 - Number(rows[4])}`, `L₁₀: ${rows[2]}`, `şimdi: ${squash(await slider(page, BEARING, ELAPSED).getAttribute('aria-valuetext') ?? '')}`];
      await expect.poll(() => drawn(page), { message: where }).toEqual([...live, '0 saat', '10.000', '20.000', '30.000']);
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

test('çalışanlar devir sayısıyla orantılı döner ve durdurulur; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet her kontrolü izler', async ({ page }) => {
  test.setTimeout(60_000);
  // Görevler hareketsizken yapılır, dönüş en sonda açılır: gösterinin oynayışını ortak testler zaten bekler.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, BEARING);

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, BEARING, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(SPEED!, 640);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(ELAPSED!, 4000);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(SPEED!, 1500);
  await drag(LOAD!, 2.1);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, BEARING);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, BEARING)).toHaveValue('2.5');
  const press = async (index: number, key: string, times = 1) => {
    await slider(page, BEARING, index).focus();
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  await press(LOAD!, 'ArrowLeft');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await press(LOAD!, 'ArrowLeft');
  await expect(taskState(page, 1)).toHaveText('✓');
  await press(LOAD!, 'ArrowRight', 27);
  await expect(slider(page, BEARING)).toHaveValue('5');
  await press(SPEED!, 'Home');
  await press(ELAPSED!, 'Home');
  await press(ELAPSED!, 'ArrowRight', 5);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await press(ELAPSED!, 'ArrowRight');
  await expect(taskState(page, 0)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = (state: BearinglifeParams) => expect(status).toHaveText(symbolText(summaryText(solve(state), false)));
  await says({ load: 5, speed: 600, elapsed: 3000 });
  await slider(page, BEARING, SPEED).fill('1440');
  await says({ load: 5, speed: 1440, elapsed: 3000 });
  await slider(page, BEARING, ELAPSED).fill('20000');
  await says(END);
  await slider(page, BEARING, LOAD).fill('2.5');
  await says({ ...END, load: 2.5 });

  // Dönüş duran sahte saatle yürür: ilk çalışan rulmanın ilk bilyesinin açısı her karede çizim kaydından okunur.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.getByRole('button', { name: 'Hareketi durdur' })).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  /** Yarım saniyede ilk bilyenin dolandığı tur, saniyesine */
  const spin = async (): Promise<number> => {
    await canvas(page).scrollIntoViewIfNeeded();
    await page.clock.runFor(100);
    await page.evaluate((balls) => {
      type Path = Array<[time: number, angle: number]>;
      const view = window as unknown as { __frame: Frame; __path: Path };
      const path: Path = (view.__path = []);
      const read = (now: number) => {
        const group = view.__frame.shapes.slice(0, balls).map((ball) => ball[0]!);
        const [cx, cy] = [0, 1].map((axis) => group.reduce((sum, at) => sum + at[axis]!, 0) / balls) as [number, number];
        path.push([now / 1000, Math.atan2(group[0]![1] - cy, group[0]![0] - cx) / (2 * Math.PI)]);
        if (path.length < 30) requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    }, BALLS);
    await page.clock.runFor(600);
    const path = await page.evaluate(() => (window as unknown as { __path: Array<[number, number]> }).__path);
    const [first, last] = [path[0]!, path.at(-1)!];
    return ((((last[1] - first[1]) % 1) + 1) % 1) / (last[0] - first[0]);
  };
  for (const speed of [600, 3000]) {
    await slider(page, BEARING, SPEED).fill(String(speed));
    // Ağır çekim 48 kat, kafes iç bileziğin 0,4 katı: 3000 d/dk'da saniyede 0,42 tur.
    expect(await spin(), `${speed} d/dk`).toBeCloseTo((0.4 * speed) / 60 / 48, 2);
  }
  await page.getByRole('button', { name: 'Hareketi durdur' }).click();
  expect(await spin()).toBe(0);
  await expect(page.getByRole('button', { name: 'Hareketi oynat' })).toBeVisible();
});

test('kilitli kapıda çarpı, bayrak, imleç ve okuma yok; gösteri sonu durağan karedir: 91 rulman çarpılı, bayrak 2500 saatte', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(BEARING.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['100 eş rulman', '0 saat', '10.000', '20.000', '30.000']);
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const l = computeLayout(size.width, size.height);

  type Color = [number, number, number];
  /** Verilen yerlerdeki pikseller; hepsi tek seferde okunur. */
  const colorsAt = (points: ReadonlyArray<readonly [number, number]>) =>
    canvas(page).evaluate((el, at) => {
      const surface = el as HTMLCanvasElement;
      const k = surface.width / surface.clientWidth;
      const ctx = surface.getContext('2d')!;
      return at.map(([x, y]) => [...ctx.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data].slice(0, 3) as [number, number, number]);
    }, points);
  const keyColor = async (name: string): Promise<Color> =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as Color;
  const near = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) < 40;
  const [failed, flag, now] = [await keyColor('failed'), await keyColor('flag'), await keyColor('now')];
  /** Merkezinde çarpı olan rulmanların yerleri */
  const crossed = async () => (await colorsAt(Array.from({ length: 100 }, (_, place) => centerOf(l, place)))).flatMap((color, place) => (near(color, failed) ? [place] : []));
  /** Bir saatte direk, imlecin üçgeni ve geçen sürenin çubuğu boyalı mı? */
  const ruler = async (hours: number) => {
    const x = rulerX(l, hours);
    const [pole, cursor, bar] = await colorsAt([[x, l.ruler.top - 4], [x, l.ruler.top + l.ruler.thick + 6], [x - 6, l.ruler.top + l.ruler.thick / 2]]);
    return [near(pole!, flag), near(cursor!, now), near(bar!, now)];
  };
  expect(await crossed()).toEqual([]);
  for (const hours of [2500, 20_000]) expect(await ruler(hours), String(hours)).toEqual([false, false, false]);
  expect(await tableOf(page)).toEqual(['—', '—', '—', '—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', symbolText(stageLabel(solve({ ...END, load: 2.5 }), true)));

  await predictOn(page, BEARING);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, BEARING)).toHaveValue('5');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['yorulmuş 91', 'çalışan 9', 'L₁₀: 2500 saat', 'şimdi: 20.000 saat']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', symbolText(stageLabel(solve(END), false)));
  expect(await crossed()).toEqual(FAILURE_ORDER.slice(0, 91).sort((a, b) => a - b));
  expect(await ruler(2500)).toEqual([true, false, true]);
  expect(await ruler(20_000)).toEqual([false, true, true]);
  expect(await ruler(25_000)).toEqual([false, false, false]);

  // Lejantın renkleri çizimdekilerdir.
  const { texts } = await recordedFrame(page);
  const inkOf = (text: string) => texts.find((item) => squash(item.text) === text)!.color.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16));
  expect(await written(page.locator('.legend[data-sim-key] li'))).toEqual(LEGEND.map(({ text }) => asWritten(squash(text))));
  const inks = { running: 'çalışan 9', failed: 'yorulmuş 91', flag: 'L₁₀: 2500 saat', now: 'şimdi: 20.000 saat' } as const;
  for (const { swatch } of LEGEND) expect(inkOf(inks[swatch]), swatch).toEqual(await keyColor(swatch));

  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // Yük geri alınınca bayrak imlecin üstüne, pano 10 çarpıya döner; süre geri alınınca imleç gider, bayrak kalır.
  await slider(page, BEARING).fill('2.5');
  await expect.poll(() => drawn(page)).toContain('yorulmuş 10');
  expect(await crossed()).toEqual(FAILURE_ORDER.slice(0, 10).sort((a, b) => a - b));
  expect(await ruler(20_000)).toEqual([true, true, true]);
  await slider(page, BEARING, ELAPSED).fill('10000');
  await expect.poll(() => drawn(page)).toContain('şimdi: 10.000 saat');
  expect(await ruler(10_000)).toEqual([false, true, true]);
  expect(await ruler(20_000)).toEqual([true, false, false]);
});
