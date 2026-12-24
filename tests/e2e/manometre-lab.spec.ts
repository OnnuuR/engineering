import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/manometer/geometry';
import { LEGEND, readoutRows, stageLabel, summaryText } from '@/components/sims/manometer/text';
import { manometerSim, type ManometerParams } from '@/lib/sim/manometer.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { MANOMETRE, pickLiquid } from './support/pages/manometreler';
import { applyWideText } from './support/wide-text';

/**
 * Manometrenin yalnızca tarayıcıda görülen yanları. Ölçek, yüzeylerin ve ölçülerin yeri, dalgıcın okuması ve yazıların
 * bütün ızgarada çakışmaması birim testlerindedir (`tests/unit/manometer-view.test.ts`); burada gerçek yazı tipi, iki
 * görev, yürüyüşün görünüme bağı ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const END: ManometerParams = { p: 2, fluid: 'water', tilt: 90 };
const NAMES = { water: 'Su', oil: 'Yağ', mercury: 'Cıva' } as const;
/** Fikstürdeki sırayla: gazın basıncı, açık kolun eğimi */
const [PRESSURE, TILT] = [0, 1];
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solve = (state: ManometerParams) => manometerSim.solve({ ...state });
const rowsOf = (state: ManometerParams) => readoutRows(solve(state), false).map((row) => squash(row.value));
const tableOf = async (page: Page) => (await page.locator('.readout tbody td').allTextContents()).map(squash);
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page) => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};
const set = async (page: Page, { p, fluid, tilt }: ManometerParams) => {
  await slider(page, MANOMETRE, PRESSURE).fill(String(p));
  await pickLiquid(page, NAMES[fluid]);
  await slider(page, MANOMETRE, TILT).fill(String(tilt));
};

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, MANOMETRE);
  // Gösteri sonu, en kısa sütun, ikinci görevin sınırı (oku sığmayan L), en yatık kol, dike yakın kol, iki kolun arasındaki
  // ölçü, en yüksek soldaki yüzey ve taşma.
  const states: ManometerParams[] = [END, { p: 0.1, fluid: 'mercury', tilt: 90 }, { p: 1, fluid: 'mercury', tilt: 30 }, { p: 0.6, fluid: 'water', tilt: 10 }, { p: 2, fluid: 'water', tilt: 80 }, { p: -1.5, fluid: 'water', tilt: 45 }, { p: -3, fluid: 'oil', tilt: 10 }, { p: 3, fluid: 'oil', tilt: 65 }];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await set(page, state);
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const [p, , , , level, h, len] = rows;
      const spills = h === '—';
      await expect
        .poll(async () => {
          const texts = await drawn(page);
          // Çizginin iki ucunda ve göstergede aynı sayı: üç kez yazar.
          return spills ? texts.some((text) => text.endsWith('taşıyor')) && texts.includes('—') : texts.includes(`h ${h}`) && texts.filter((text) => text === level).length >= 3;
        }, { message: where })
        .toBe(true);
      const { texts, width } = await recordedFrame(page);
      expect(texts.map(({ text }) => squash(text)), where).toContain(`p ${p}`);
      // Kol yatıkken tablonun yazdığı L tuvalde de yazar.
      expect(texts.map(({ text }) => squash(text)).filter((text) => text.startsWith('L ')), where).toEqual(state.tilt === 90 || len === '—' ? [] : [`L ${len}`]);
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

test('iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; yürüyen dalgıcın göstergesi bulunduğu yerin basıncıdır ve durdurulur', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  // Dalgıcın göğsündeki noktanın yeri: her karede pembe dolgulu dairelerin merkezi ve saydamlığı
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const view = window as unknown as { __dots: number[][] };
    let at = [0, 0];
    const [clearRect, arc, fill] = [proto.clearRect, proto.arc, proto.fill];
    proto.clearRect = function (...args) { view.__dots = []; return clearRect.apply(this, args); };
    proto.arc = function (...args) { at = [args[0], args[1]]; return arc.apply(this, args); };
    proto.fill = function (...args: unknown[]) {
      if (this.fillStyle === '#f472b6') view.__dots.push([...at, this.globalAlpha]);
      return (fill as (...rest: unknown[]) => void).apply(this, args);
    };
  });
  await openGateAfterDemoOf(page, MANOMETRE);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, MANOMETRE, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(target).toHaveValue(String(to));
  };
  await drag(PRESSURE, -2);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(PRESSURE, -2.8);
  await expect(taskState(page, 0)).toHaveText('✓');
  await page.locator('.controls .segment', { hasText: 'Cıva' }).click();
  await drag(PRESSURE, 1);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(TILT, 25);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, MANOMETRE);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, MANOMETRE, PRESSURE)).toHaveValue('0');
  const press = async (index: number, key: string, times: number, value: string) => {
    await slider(page, MANOMETRE, index).focus();
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
    await expect(slider(page, MANOMETRE, index)).toHaveValue(value);
  };
  await press(PRESSURE, 'Home', 1, '-3');
  await expect(taskState(page, 0)).toHaveText('✓');
  await press(TILT, 'Home', 1, '10');
  // Seçenekler tek radyo grubudur: odak seçili olandadır, ok tuşu bir sonrakini seçer.
  await page.locator('.controls').getByRole('radio', { name: 'Su', exact: true }).focus();
  for (const name of ['Yağ', 'Cıva']) {
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.controls').getByRole('radio', { name, exact: true })).toBeChecked();
  }
  await press(PRESSURE, 'End', 1, '3');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await press(PRESSURE, 'ArrowLeft', 20, '1');
  await expect(taskState(page, 1)).toHaveText('✓');
  // Özet durulunca okunur; üç kontrolün değerini de söyler.
  const last: ManometerParams = { p: 1, fluid: 'mercury', tilt: 10 };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solve(last), last, false));

  // Hareket açık, sahte saatle: bir turda her karede dalgıcın yeri çizimden, sayısı göstergeden okunur. Kapı
  // cevaplanmış olduğundan gösteri yeniden oynamaz; sayfa gösterinin sonunda açılır.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await expect(slider(page, MANOMETRE, PRESSURE)).toHaveValue('2');
  await canvas(page).scrollIntoViewIfNeeded();
  const l = await layoutOf(page);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  type Sample = { dots: number[][]; value: number };
  const watch = async (frames: number): Promise<Sample[]> => {
    await page.evaluate((count) => {
      const view = window as unknown as { __dots: number[][]; __frame: { texts: Array<{ text: string; size: number }> }; __seen: Sample[] };
      const seen: Sample[] = (view.__seen = []);
      const look = () => {
        // Göstergenin sayısı tuvaldeki en büyük yazıdır.
        const [reading] = [...view.__frame.texts].sort((a, b) => b.size - a.size);
        seen.push({ dots: view.__dots.map((dot) => [...dot]), value: Number(reading!.text.replace(/\s*kPa$/, '').replace(',', '.').replace('−', '-')) });
        if (seen.length < count) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }, frames);
    await page.clock.runFor(16 * (frames + 20));
    return page.evaluate(() => (window as unknown as { __seen: Sample[] }).__seen);
  };
  const seen = await watch(700);
  // Elle: 2 kPa'lık gaz suyu soldaki kolda 98,1, açık kolda 301,9 mm yüksekliğe getirir.
  const wrong: string[] = [];
  const values = seen.map(({ dots, value }, i) => {
    const [walker, ...others] = dots.filter(([x, , alpha]) => alpha === 1 && x! > l.panel.right);
    if (!walker || others.length > 0) return void wrong.push(`${i}: ${dots.length} nokta`);
    const height = (l.pivot[1] - walker[1]!) / l.scale;
    const left = walker[0]! < l.pivot[0] - 45 * l.scale;
    const expected = left && height >= 98.1 ? 2 : !left && height >= 301.8 ? 0 : 2 + 0.00981 * (98.06 - height);
    if (Math.abs(value - expected) > 0.055) wrong.push(`${i}: ${height.toFixed(1)} mm, gösterge ${value}, beklenen ${expected.toFixed(2)}`);
    return value;
  });
  expect(wrong.slice(0, 5)).toEqual([]);
  // Bir turda dipte 3,4 kPa'ya çıkar, açık yüzeyde sıfıra iner; en uzun durduğu değerlerden biri iki ucun 2,0'ıdır.
  expect([Math.max(...(values as number[])), Math.min(...(values as number[]))]).toEqual([3.4, 0]);
  expect(values.filter((value) => value === 2).length).toBeGreaterThan(120);
  await page.getByRole('button', { name: 'Dalgıcı durdur' }).click();
  await page.clock.runFor(100);
  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.clock.runFor(1500);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);
  await page.getByRole('button', { name: 'Dalgıcı yürüt' }).click();
  await page.clock.runFor(2500);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).not.toBe(still);
});

test('kilitli kapıda yalnızca düzenek çizilir; gösteri sonu durağan karedir: soldaki yüzey alçakta, çizginin iki ucunda aynı basınç', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(MANOMETRE.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['gaz tankı', 'hava']);
  expect(await tableOf(page)).toEqual(Array.from({ length: 8 }, () => '—'));
  const opening: ManometerParams = { ...END, p: 0 };
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solve(opening), opening, true));

  const l = await layoutOf(page);
  type Color = readonly number[];
  /** Borunun koordinatlarında bir nokta [mm]: x açık kolun dibinden sağa, y yukarı */
  const pixel = async (x: number, y: number): Promise<Color> => (await readPixels(page, l.pivot[0] + x * l.scale - 0.25, l.pivot[1] - y * l.scale - 0.25, 0.5, 0.5))[0]!.slice(0, 3);
  const swatch = async (name: string): Promise<Color> => (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number);
  const near = (a: Color, b: Color) => Math.hypot(...a.map((value, i) => value - b[i]!));
  const colors = Object.fromEntries(await Promise.all(LEGEND.map(async (item) => [item.swatch, await swatch(item.swatch)] as const)));
  // Açılışta iki kolda da su 200 mm'dedir: 180 mm su, 220 mm boş.
  for (const x of [-90, 0]) {
    expect(near(await pixel(x, 180), colors.water!)).toBeLessThan(12);
    expect(near(await pixel(x, 220), colors.water!)).toBeGreaterThan(80);
  }

  await predictOn(page, MANOMETRE);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, MANOMETRE)).toHaveValue('2');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['p 2,0 kPa', 'h 203,9 mm', 'çizgide basınç eşit', '0,0 kPa']));
  expect((await drawn(page)).filter((text) => text === '2,0 kPa')).toHaveLength(3);
  expect(await tableOf(page)).toEqual(rowsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solve(END), END, false));
  // Soldaki yüzey 98, sağdaki 302 mm'de: solda 120 mm boş, sağda 290 mm hâlâ su.
  expect(near(await pixel(-90, 75), colors.water!)).toBeLessThan(12);
  expect(near(await pixel(-90, 125), colors.water!)).toBeGreaterThan(80);
  expect(near(await pixel(0, 285), colors.water!)).toBeLessThan(12);
  // Çizgi iki kolun arasında soldaki yüzeyin düzeyindedir.
  expect(near(await pixel(-45, 98.06), colors.level!)).toBeLessThan(40);
  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // Lejantın renkleri çizimdekilerdir: üç sıvı dirsekte, h ile L kendi yazılarının renginde.
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  await slider(page, MANOMETRE, TILT).fill('45');
  await slider(page, MANOMETRE, PRESSURE).fill('1');
  for (const fluid of ['water', 'oil', 'mercury'] as const) {
    await pickLiquid(page, NAMES[fluid]);
    await expect.poll(() => tableOf(page)).toEqual(rowsOf({ p: 1, fluid, tilt: 45 }));
    await expect.poll(async () => near(await pixel(60, 60), colors[fluid]!), { message: fluid }).toBeLessThan(12);
  }
  await pickLiquid(page, 'Su');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['h 101,9 mm', 'L 144,2 mm']));
  const { texts } = await recordedFrame(page);
  const inkOf = (start: string) => texts.find((item) => item.text.startsWith(start))!.color.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16));
  expect([inkOf('1,0'), inkOf('h '), inkOf('L ')]).toEqual([colors.level, colors.height, colors.length]);
});
