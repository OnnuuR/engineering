import { expect, test, type Page } from './support/test';
import { computeLayout, endPoint, stationX } from '@/components/sims/balancing/geometry';
import { LEGEND, SLOW_NOTE, readoutRows, stageLabel, summaryText } from '@/components/sims/balancing/text';
import { ROTOR, balancingSim, type BalancingParams, type Method } from '@/lib/sim/balancing.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { DENGELEME, pickWeight } from './support/pages/dengeleme';
import { applyWideText } from './support/wide-text';

/**
 * Rotorun iki görünüşünün yalnızca tarayıcıda görülen yanları. Ölçek, okların yönü, iki görünüşün birbirini tutması ve
 * yazıların bütün ızgarada çakışmaması birim testlerindedir (`tests/unit/balancing-view.test.ts`); burada gerçek yazı
 * tipi, iki görev, hareketin modele bağı ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const END: BalancingParams = { speed: 3000, angle: 180, method: 'none' };
const WEIGHTS: Record<Method, string> = { none: 'Ağırlık yok', one: 'Tek ağırlık, ortada', two: 'İki ağırlık, disklerde' };
/** Fikstürdeki sırayla: dönme hızı, iki fazlalığın arasındaki açı */
const [SPEED, ANGLE] = [0, 1];
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solved = (state: BalancingParams) => balancingSim.solve({ ...state });
const rowsOf = (state: BalancingParams) => readoutRows(solved(state), state, false).map((row) => squash(row.value));
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = (frame: Frame) => frame.texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page) => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};
const fill = async (page: Page, { speed, angle, method }: BalancingParams) => {
  await slider(page, DENGELEME, SPEED).fill(String(speed));
  await slider(page, DENGELEME, ANGLE).fill(String(angle));
  await pickWeight(page, WEIGHTS[method]);
};

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, DENGELEME);
  // Gösteri sonu, en büyük çekiş, en uzun yazılar (iki ağırlık, ara açı) ve duran dengesiz rotor
  const states: BalancingParams[] = [END, { ...END, angle: 0 }, { ...END, angle: 105 }, { ...END, angle: 105, method: 'two' }, { speed: 0, angle: 45, method: 'none' }];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await fill(page, state);
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      const [weight, statics, dynamics, , , , bearing] = rows;
      await canvas(page).scrollIntoViewIfNeeded();
      const expected = [`statik denge: ${statics}`, `dinamik denge: ${dynamics}`, `φ = ${state.angle}°`, state.speed === 0 ? 'duruyor' : `${state.speed} d/dk`, bearing, ...(state.method === 'none' ? [] : [`takılan ${weight}`])];
      await expect.poll(async () => drawn(await recordedFrame(page)), { message: where }).toEqual(expect.arrayContaining(expected));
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

test('iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; yatak okları her turda bir kez yer değiştirir, görüntü durdurulur, duran rotorun ağır yanı alta iner', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, DENGELEME);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, DENGELEME, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(target).toHaveValue(String(to));
  };
  await page.locator('.controls .segment', { hasText: 'Tek ağırlık' }).click();
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(ANGLE, 15);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(ANGLE, 0);
  await page.locator('.controls .segment', { hasText: 'Ağırlık yok' }).click();
  await drag(SPEED, 1300);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan. PageUp ve PageDown aralığın onda birini atlar.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, DENGELEME);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, DENGELEME, SPEED)).toHaveValue('0');
  const press = async (index: number, keys: Array<[key: string, times: number]>, value: string) => {
    await slider(page, DENGELEME, index).focus();
    for (const [key, times] of keys) for (let i = 0; i < times; i++) await page.keyboard.press(key);
    await expect(slider(page, DENGELEME, index)).toHaveValue(value);
  };
  await press(ANGLE, [['Home', 1]], '0');
  await press(SPEED, [['PageUp', 4]], '1200');
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await press(SPEED, [['End', 1], ['ArrowLeft', 2]], '2800');
  // Seçenekler tek radyo grubudur: odak seçili olandadır, ok tuşu bir sonrakini seçer.
  await page.locator('.controls').getByRole('radio', { name: 'Ağırlık yok', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.controls').getByRole('radio', { name: 'Tek ağırlık, ortada', exact: true })).toBeChecked();
  await expect(taskState(page, 0)).toHaveText('✓');
  // Özet durulunca okunur; üç kontrolün değerini de söyler.
  const last: BalancingParams = { speed: 2800, angle: 0, method: 'one' };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solved(last), last, false));

  // Görünümün modele bağı: hareket açık, sahte saatle (kare başına 16 ms) izlenir; okların ucu çizim kaydından okunur.
  // Kapı cevaplanmış olduğundan gösteri yeniden oynamaz.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await expect(slider(page, DENGELEME, SPEED)).toHaveValue('3000');
  await canvas(page).scrollIntoViewIfNeeded();
  const l = await layoutOf(page);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  type Path = Array<[time: number, left: number, right: number]>;
  /** Her karede iki okun ucunun eksenden yüksekliği [px]; ok çizilmediyse 0 */
  const watch = async (frames: number): Promise<Path> => {
    await page.evaluate(
      ([left, right, axis, count]) => {
        const view = window as unknown as { __frame: Frame; __path: Path };
        const path: Path = (view.__path = []);
        const tip = (x: number) => {
          const arrow = view.__frame.shapes.find((points) => Math.abs(points[0]![0] - x) < 0.01);
          return arrow ? axis! - arrow[0]![1] : 0;
        };
        const look = (now: number) => {
          path.push([now / 1000, tip(left!), tip(right!)]);
          if (path.length < count!) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      },
      [stationX(l, 0), stationX(l, ROTOR.span / 1000), l.side.y, frames],
    );
    await page.clock.runFor(16 * (frames + 20));
    return page.evaluate(() => (window as unknown as { __path: Path }).__path);
  };
  /** Yükselerek sıfırı geçtiği anlar [s]: art arda ikisinin arası bir turdur. */
  const rises = (path: Path, side: 1 | 2) => path.flatMap((entry, i) => (i > 0 && path[i - 1]![side] <= 0 && entry[side] > 0 ? [entry[0]] : []));
  const opposite = await watch(320);
  // 329,0 N ile 493,5 N'luk fazlalık çekişi aynı ölçektedir: okun en uzun hâli modelin söylediğidir.
  expect(Math.max(...opposite.map(([, left]) => left)) / l.perN).toBeCloseTo(329, -1);
  expect(Math.max(...opposite.map(([, left, right]) => Math.abs(left + right)))).toBeLessThan(0.01);
  // 3000 d/dk, yüz kat yavaş: iki saniyede bir tur. Duraklatılan kare değişmez.
  const [first, second] = rises(opposite, 1) as [number, number];
  expect(second - first).toBeCloseTo(2, 1);
  await slider(page, DENGELEME, ANGLE).fill('0');
  await slider(page, DENGELEME, SPEED).fill('1500');
  await page.clock.runFor(100);
  const same = await watch(520);
  expect(Math.max(...same.map(([, left, right]) => Math.abs(left - right)))).toBeLessThan(0.01);
  expect(Math.max(...same.map(([, left]) => left)) / l.perN).toBeCloseTo(123.4, -1);
  const [start, next] = rises(same, 1) as [number, number];
  expect(next - start).toBeCloseTo(4, 1);
  await page.getByRole('button', { name: 'Görüntüyü durdur' }).click();
  await page.clock.runFor(100);
  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.clock.runFor(1500);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);
  await page.getByRole('button', { name: 'Görüntüyü oynat' }).click();
  await page.clock.runFor(500);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).not.toBe(still);
  // Hız sıfıra inince rotorun ağır yanı alta döner ve hareket biter: iki fazlalık da eksenin altındadır.
  await slider(page, DENGELEME, SPEED).fill('0');
  await page.clock.runFor(6000);
  const below = endPoint(l, ROTOR.radius / 1000, -Math.PI / 2);
  const red = await page.locator('.legend .swatch--excess').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect((await readPixels(page, ...below, 0.5, 0.5))[0]!.slice(0, 3).join(', ')).toBe(red.match(/\d+/g)!.join(', '));
  const rest = await digestPixels(page, 0, 0, l.width, l.height);
  await page.clock.runFor(1500);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(rest);
});

test('kilitli kapıda ok ve değer yok; kapıdan sonra gösteri sonu durağan karedir: sol yatak yukarı, sağ yatak aşağı çekilir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(DENGELEME.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect
    .poll(async () => drawn(await recordedFrame(page)))
    .toEqual(['sol uçtan bakış', 'statik denge: var', 'φ = 180°', 'duruyor', 'yandan bakış', 'dinamik denge: ?', '100', '400 mm', '100', 'sol yatak', '?', 'sağ yatak', '?']);
  const l = await layoutOf(page);
  type Color = readonly number[];
  const pixel = async ([x, y]: readonly [number, number]): Promise<Color> => (await readPixels(page, x, y, 0.5, 0.5))[0]!.slice(0, 3);
  const swatch = async (name: string): Promise<Color> => (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number);
  const [excess, weight, pull, mass] = [await swatch('excess'), await swatch('weight'), await swatch('pull'), await swatch('mass')];
  const near = (a: Color, b: Color) => Math.hypot(...a.map((value, i) => value - b[i]!));
  const bearings = [stationX(l, 0), stationX(l, ROTOR.span / 1000)] as const;
  /** Okların gövdesinde, yatağın bloğunun dışında birer nokta: solda eksenin üstü, sağda altı */
  const arrows = [[bearings[0], l.side.y - 20], [bearings[1], l.side.y + 20]] as const;
  for (const point of arrows) expect(near(await pixel(point), pull)).toBeGreaterThan(150);
  expect((await recordedFrame(page)).shapes).toEqual([]);
  expect(await tableOf(page)).toEqual(Array.from({ length: 7 }, () => '—'));
  const opening: BalancingParams = { ...END, speed: 0 };
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solved(opening), opening, true));
  await expect(page.locator('[data-sim-toolbar] p')).toHaveText('Hızı, fazlalıkların açısını ve takılan ağırlığı kontrollerle değiştir.');

  await predictOn(page, DENGELEME);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, DENGELEME)).toHaveValue('3000');
  await expect.poll(async () => drawn(await recordedFrame(page))).toEqual(expect.arrayContaining(['329,0 N', 'zıt yönlere', 'dinamik denge: yok', '3000 d/dk']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solved(END), END, false));
  // Ana etki: iki ok, biri eksenin üstünde biri altında, en az 45 piksel. Çizimin renkleri lejantınkilerdir.
  const tips = (await recordedFrame(page)).shapes.map(([tip]) => tip!);
  expect(tips.map(([x]) => x)).toEqual([expect.closeTo(bearings[0], 3), expect.closeTo(bearings[1], 3)]);
  expect(l.side.y - tips[0]![1]).toBeGreaterThan(45);
  expect(tips[1]![1] - l.side.y).toBeCloseTo(l.side.y - tips[0]![1], 3);
  for (const point of arrows) expect(near(await pixel(point), pull)).toBeLessThan(12);
  expect(near(await pixel(endPoint(l, ROTOR.radius / 1000, Math.PI / 2)), excess)).toBeLessThan(12);
  expect(near(await pixel([l.end.x, l.end.y]), mass)).toBeLessThan(12);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual([...LEGEND.map(({ text }) => squash(text)), SLOW_NOTE]);

  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // İki ağırlık takılınca oklar kaybolur; sol diskteki yeşil ağırlık fazlalığın tam karşısındadır.
  await pickWeight(page, WEIGHTS.two);
  await expect.poll(async () => drawn(await recordedFrame(page))).toEqual(expect.arrayContaining(['0,0 N', 'çekiş yok', 'dinamik denge: var', 'takılan 2 × 50 g']));
  expect((await recordedFrame(page)).shapes).toEqual([]);
  expect(near(await pixel([stationX(l, ROTOR.left / 1000), l.side.y + ROTOR.radius * l.perMm]), weight)).toBeLessThan(12);
});
