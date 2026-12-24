import { expect, test, type Page } from './support/test';
import { computeLayout, levelY, powerY, tankWidth, timeX } from '@/components/sims/flywheel/geometry';
import { LEGEND, SLOW_NOTE, readoutRows, stageLabel, summaryText } from '@/components/sims/flywheel/text';
import { flywheelSim, type FlywheelParams } from '@/lib/sim/flywheel.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { VOLAN } from './support/pages/volan';
import { applyWideText } from './support/wide-text';

/**
 * Presin deposu ve güç grafiğinin yalnızca tarayıcıda görülen yanları. Ölçek, hareketin yönü, renkler ve yazıların bütün
 * ızgarada çakışmaması birim testlerindedir (`tests/unit/flywheel-view.test.ts`); burada gerçek yazı tipi, iki görev,
 * hareketin modele bağı ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const END: FlywheelParams = { inertia: 80, speed: 240, work: 2 };
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solved = (state: FlywheelParams) => flywheelSim.solve({ ...state });
const rowsOf = (state: FlywheelParams) => readoutRows(solved(state), false).map((row) => squash(row.value));
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = (frame: Frame) => frame.texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page) => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};
/** Fikstürdeki sırayla: atalet momenti, vuruştan önceki hız, vuruşun işi */
const [INERTIA, SPEED, WORK] = [0, 1, 2];
const fill = async (page: Page, { inertia, speed, work }: FlywheelParams) => {
  for (const [index, value] of [[INERTIA, inertia], [SPEED, speed], [WORK, work]] as const) await slider(page, VOLAN, index).fill(String(value));
};

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, VOLAN);
  // Gösteri sonu; yazıların deponun tabanına, tepesine ve birbirine en çok yaklaştığı uçlar.
  const states: FlywheelParams[] = [END, { inertia: 20, speed: 200, work: 3 }, { inertia: 100, speed: 300, work: 1 }, { inertia: 20, speed: 300, work: 3 }];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await fill(page, state);
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      const [, taken, slowest, delta, peak, motor] = rows;
      await canvas(page).scrollIntoViewIfNeeded();
      await expect
        .poll(async () => drawn(await recordedFrame(page)), { message: where })
        .toEqual(expect.arrayContaining([`${state.speed} d/dk`, slowest, `kova ${taken}`, `δ = ${delta}`, `vuruş ${peak}`, `motor ${motor}`, `I = ${state.inertia} kg·m²`]));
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

test('iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; seviye her vuruşta bir anda iner, yavaşça dolar ve duraklatılır', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, VOLAN);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, VOLAN, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(WORK, 3);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(SPEED, 290);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(WORK, 2);
  await drag(INERTIA, 47);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan. PageUp ve PageDown aralığın onda birini atlar.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, VOLAN);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, VOLAN, INERTIA)).toHaveValue('20');
  const press = async (index: number, keys: Array<[key: string, times: number]>, value: string) => {
    await slider(page, VOLAN, index).focus();
    for (const [key, times] of keys) for (let i = 0; i < times; i++) await page.keyboard.press(key);
    await expect(slider(page, VOLAN, index)).toHaveValue(value);
  };
  await press(WORK, [['End', 1]], '3');
  await press(INERTIA, [['End', 1], ['PageDown', 1]], '92');
  await expect(taskState(page, 0)).toHaveText('✓');
  await press(SPEED, [['End', 1], ['ArrowLeft', 2]], '280');
  await press(WORK, [['ArrowLeft', 2]], '2');
  await press(INERTIA, [['Home', 1], ['PageUp', 3], ['ArrowRight', 4]], '48');
  await expect(taskState(page, 1)).toHaveText('✓');
  // Özet durulunca okunur; üç kontrolün değerini de söyler.
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solved({ inertia: 48, speed: 280, work: 2 }), false));

  // Görünümün modele bağı: hareket açık, sahte saatle (kare başına 16 ms) iki dönem izlenir; suyun yüzeyi çizim kaydından
  // okunur. Kapı cevaplanmış olduğundan gösteri yeniden oynamaz.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await expect(slider(page, VOLAN, INERTIA)).toHaveValue('80');
  await fill(page, { inertia: 20, speed: 240, work: 2 });
  await canvas(page).scrollIntoViewIfNeeded();
  const l = await layoutOf(page);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  type Path = Array<[time: number, depth: number]>;
  const watch = async (frames: number): Promise<Path> => {
    await page.evaluate(
      ([left, base, count]) => {
        const view = window as unknown as { __frame: Frame; __path: Path };
        const path: Path = (view.__path = []);
        const look = (now: number) => {
          // Su, sol duvardan başlayıp tabana inen tek dikdörtgendir.
          const water = view.__frame.bars.find((bar) => Math.abs(bar.left - left!) < 0.01 && Math.abs(bar.bottom - base!) < 0.01);
          if (water) path.push([now / 1000, base! - water.top]);
          if (path.length < count!) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      },
      [l.tank.x, l.tank.base, frames],
    );
    await page.clock.runFor(16 * (frames + 20));
    return page.evaluate(() => (window as unknown as { __path: Path }).__path);
  };
  const path = await watch(520);
  /** Derinlikten hız [d/dk]: 300 d/dk'nın derinliği eksenin tepesidir. */
  const rpm = (depth: number) => 300 * Math.sqrt(depth / (l.tank.base - levelY(l, 300)));
  const depths = path.map(([, depth]) => depth);
  expect(Math.abs(rpm(Math.max(...depths)) - 240)).toBeLessThan(1);
  expect(Math.abs(rpm(Math.min(...depths)) - 202.9)).toBeLessThan(1);
  // İzleme dönemin rastgele bir anında başlar; bu yüzden art arda iki alt nokta arasına, yani tam bir döneme bakılır: dört
  // saniye sürer (dört kat yavaş), bunun yalnızca 0,4 saniyesinde seviye iner. Son ikisi alınır: saat değiştikten sonra
  // görünümün ilk karesi 0,1 saniyelik en büyük adımı atar ve izlemenin başında sahte bir alt nokta bırakabilir.
  const lows = path.flatMap(([time, depth], i) => (i > 0 && i < path.length - 1 && depth < depths[i - 1]! && depth < depths[i + 1]! ? [time] : []));
  expect(lows.length).toBeGreaterThanOrEqual(2);
  const [first, second] = lows.slice(-2) as [number, number];
  expect(second - first).toBeCloseTo(4, 1);
  const falling = path.filter(([time, depth], i) => time > first && time <= second && depth < depths[i - 1]!);
  expect(falling.length * 0.016).toBeCloseTo(0.4, 1);
  // Volanın kutusunda yalnızca kolları, grafiğin kulenin sağında ve şeridin üstünde kalan parçasında yalnızca zaman çizgisi
  // oynar. Yarım saniyede volan yaklaşık yarım tur atar (beş kolu üst üste gelmez), çizgi 0,4 saniyelik kuleden çıkar.
  const [{ x, y, scale }, right, top] = [l.press, timeX(l, 0.1) + 2, powerY(l, 30)];
  const parts: Record<string, [x: number, y: number, width: number, height: number]> = {
    'volanın kolları': [x + 13 * scale, y + 3 * scale, 66 * scale, 66 * scale],
    'zaman çizgisi': [right, top, l.strip.right - right, powerY(l, 2) - 2 - top],
    'bütün sahne': [0, 0, l.width, l.height],
  };
  const traces = () => Promise.all(Object.values(parts).map((box) => digestPixels(page, ...box)));
  await page.getByRole('button', { name: 'Hareketi durdur' }).click();
  await page.clock.runFor(100);
  const still = await traces();
  await page.clock.runFor(1500);
  expect(await traces()).toEqual(still);
  await page.getByRole('button', { name: 'Hareketi oynat' }).click();
  await page.clock.runFor(500);
  const moved = await traces();
  expect(Object.keys(parts).filter((_, i) => moved[i] === still[i]), 'hareket sürerken yerinde kalan').toEqual([]);
});

test('kilitli kapıda motorun şeridi, kova ve değer yok; kapıdan sonra gösteri sonu durağan karedir ve seviye dörtte bir kadar iner', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(VOLAN.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(async () => drawn(await recordedFrame(page))).toEqual(['d/dk', '100', '200', '300', '240 d/dk', 'I = 20 kg·m²', 'güç', 'vuruş 20 kW', '0,1 s', '1 s', 'motor: ?']);
  const l = await layoutOf(page);
  const pixel = async (x: number, y: number) => (await readPixels(page, x, y, 0.5, 0.5))[0]!.slice(0, 3) as [number, number, number];
  const swatch = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [store, stroke, motor] = [await swatch('store'), await swatch('stroke'), await swatch('motor')];
  const near = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((value, i) => value - b[i]!));
  /** Motorun şeridinin ortası: grafiğin sağ yarısında, 1 kW yüksekliğinde */
  const band = [timeX(l, 0.6), powerY(l, 1)] as const;
  /** Kovanın yeri: en küçük volanın duvarları arasında, iki hızın arasında */
  const bucket = [l.tank.x + tankWidth(l, 20) * 0.8, levelY(l, 236)] as const;
  expect(near(await pixel(...band), motor)).toBeGreaterThan(100);
  const [waterRed, , waterBlue] = await pixel(...bucket);
  expect(waterBlue).toBeGreaterThan(waterRed + 60);
  expect(await tableOf(page)).toEqual(Array.from({ length: 6 }, () => '—'));
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solved({ ...END, inertia: 20 }), true));
  await expect(page.locator('[data-sim-toolbar] p')).toHaveText('Volanı, hızını ve vuruşu kaydırıcılarla değiştir.');

  await predictOn(page, VOLAN);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, VOLAN)).toHaveValue('80');
  await expect.poll(async () => drawn(await recordedFrame(page))).toEqual(expect.arrayContaining(['231,3 d/dk', 'kova 1,80 kJ', 'δ = %3,7', 'motor 2,0 kW']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solved(END), false));
  // Çizimin renkleri lejantınkilerdir: motorun şeridi, volanın göbeği, presin zımbası.
  expect(near(await pixel(...band), motor)).toBeLessThan(12);
  const press = ([u, v]: readonly [number, number]) => [l.press.x + u * l.press.scale, l.press.y + v * l.press.scale] as const;
  expect(near(await pixel(...press([46, 36])), store)).toBeLessThan(12);
  expect(near(await pixel(...press([46, 112])), stroke)).toBeLessThan(12);
  const [emptyRed, , emptyBlue] = await pixel(...bucket);
  expect(emptyRed).toBeGreaterThan(emptyBlue + 15);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual([...LEGEND.map(({ text }) => text), SLOW_NOTE]);

  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // Ana etki: küçük volanda aynı kova seviyeyi dört kat çok indirir. Suyun yüzeyi çizim kaydından okunur.
  const drop = async () => {
    const water = (await recordedFrame(page)).bars.find((bar) => Math.abs(bar.left - l.tank.x) < 0.01 && Math.abs(bar.bottom - l.tank.base) < 0.01)!;
    return water.top - levelY(l, 240);
  };
  const small = await drop();
  await slider(page, VOLAN).fill('20');
  await expect.poll(async () => drawn(await recordedFrame(page))).toContain('δ = %16,7');
  const large = await drop();
  expect(large).toBeGreaterThan(34);
  expect(large / small).toBeCloseTo(4, 3);
});
