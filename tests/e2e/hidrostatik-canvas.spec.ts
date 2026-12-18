import { expect, MOBIL, test, type Page } from './support/test';
import {
  areaToWidth,
  barHeight,
  handlePosition,
  levelToY,
  wedgeWidth,
  type Layout,
} from '@/components/sims/hydrostatic/geometry';
import { solveSteppedVessel } from '@/lib/physics/hydrostatic';
import { HYDRO_BASE_AREA_M2, HYDRO_BODY_HEIGHT_M, toVesselInput, type HydrostaticParams } from '@/lib/sim/hydrostatic.sim';
import { digestPixels, readPixels, recordCanvas, recordedFrame, type Frame, type Rgba } from './support/canvas';
import { areaSlider, layoutOf, levelSlider, openGateAfterDemo, readoutCells, setState, valueIn } from './support/hydrostatic';

/**
 * Depo çizimi modelin söylediğini söyler. Beklenen konumlar çizimin kullandığı saf
 * fonksiyonlardan (yerleşim, fizik) hesaplanır; okunan ise tuvale gerçekten çizilendir:
 * kaydedilen yazılar, doldurulan ok uçları ve pikseller.
 *
 * Sayfanın ana iletisi burada bir testtir: üst bölümün kesiti değişirken basınç üçgeni ve F
 * sütunu (bütün sütun dikdörtgeni, üstündeki boşluk dahil) pikseli pikseline yerinde durur,
 * yalnızca W sütunu değişir.
 */

const WATER: HydrostaticParams = { fluid: 'water', h: 6, a2: 0.2 };

const near =
  (target: [number, number, number], minAlpha = 200) =>
  (pixel: Rgba) =>
    pixel[3] > minAlpha && target.every((channel, i) => Math.abs((pixel[i] as number) - channel) <= 28);
const isStaticBlue = near([106, 168, 255]); // --c-static
const isGrey = near([142, 155, 181]); // --c-loss
// Ölçü çizgisi 1,5 px kalınlığındadır: üstüne düşen piksel en az dörtte üçü kadar boyanır.
const isGreenLine = near([95, 211, 141], 150); // --c-elevation
const share = (list: Rgba[], test: (pixel: Rgba) => boolean) => list.filter(test).length / list.length;

/** B bölgesi: derinlik ölçüsünden üçgenin tam ölçeğine, üst bandın altından tuvalin dibine. */
const chartRegion = (page: Page, layout: Layout) =>
  digestPixels(page, layout.dimensionX - 4, layout.chart.top, layout.chart.right - layout.dimensionX + 4, layout.height - layout.chart.top);

/** Sütunun grafik alanındaki bütün dikdörtgeni: dolu kısmı ve üstündeki boşluk, tam ölçeğe kadar. */
const columnRegion = (page: Page, layout: Layout, left: number) =>
  digestPixels(page, left, layout.chart.top, layout.barWidth, layout.plotHeight);

/**
 * Sütun ve altındaki satırlar, tuvalin dibine dek: adı ve (geniş sahnede) yanındaki etiketlerin
 * F'nin altına taşan hiçbir parçası.
 */
const columnWithRows = (page: Page, layout: Layout, left: number) =>
  digestPixels(page, left, layout.chart.top, layout.barWidth, layout.height - layout.chart.top);

const isPainted = (pixel: Rgba) => pixel[3] > 0;

const pixelAt = async (page: Page, x: number, y: number): Promise<Rgba> => (await readPixels(page, x, y, 1, 1))[0] as Rgba;

/** Derinlik ölçü çizgisinin ortasından geçen üç piksellik sıra: çizgi hangi piksele düşerse düşsün içindedir. */
const dimensionRow = (page: Page, layout: Layout) =>
  readPixels(page, layout.dimensionX - 1.5, (levelToY(layout, WATER.h) + layout.baseY) / 2, 3, 1);

/** Kaydedilen karedeki ok uçları: ucun yeri ve baktığı yön. */
function arrowHeads(frame: Frame): Array<{ x: number; tipY: number; direction: 'up' | 'down' }> {
  return frame.shapes
    .filter((shape) => shape.length === 3)
    .map(([tip, left, right]) => {
      if (!tip || !left || !right) throw new Error('eksik ok ucu');
      // Uç, tabanının öbür yanındadır: aşağı bakan okun ucu tabanından aşağıdadır.
      return { x: tip[0], tipY: tip[1], direction: tip[1] > left[1] ? 'down' : 'up' };
    });
}

const solve = (state: HydrostaticParams) => solveSteppedVessel(toVesselInput(state));

test.beforeEach(async ({ page }) => {
  // Gösteri beklenmesin: üst bölüm doğrudan hedefine gelir.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('tuval, piksel boyutuyla aynı CSS kutusuna çizilir; tutamaç serbest yüzeyin üstündedir', { tag: MOBIL }, async ({ page }) => {
  await openGateAfterDemo(page);
  expect(
    await page.locator('.stage canvas').evaluate((el) => {
      const c = el as HTMLCanvasElement;
      const rect = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio);
      return [c.width / dpr - rect.width, c.height / dpr - rect.height];
    }),
  ).toEqual([0, 0]);

  const layout = await layoutOf(page);
  for (const h of [1, 6, 12]) {
    await levelSlider(page).fill(String(h));
    const expected = handlePosition(layout, h);
    // Tutamacın merkezinin beklenen yerden uzaklığı [px].
    await expect
      .poll(() =>
        page.locator('.handle').evaluate((el, target) => {
          const stage = (el.closest('.stage') as HTMLElement).querySelector('canvas') as HTMLCanvasElement;
          const a = el.getBoundingClientRect();
          const b = stage.getBoundingClientRect();
          return Math.hypot(a.left + a.width / 2 - b.left - target.x, a.top + a.height / 2 - b.top - target.y);
        }, expected),
      )
      .toBeLessThan(0.5);
  }
});

test('tuvaldeki her değer okuma tablosundaki hücreyle aynı metindir', async ({ page }) => {
  await recordCanvas(page);
  await openGateAfterDemo(page);
  const canvasTexts = async () => (await recordedFrame(page)).texts.map((item) => item.text);

  for (const state of [
    WATER,
    { fluid: 'water', h: 12, a2: 4.5 },
    { fluid: 'gasoline', h: 8, a2: 2 },
    { fluid: 'water', h: 1.1, a2: 1.9 },
  ] satisfies HydrostaticParams[]) {
    await setState(page, state);
    const where = JSON.stringify(state);
    // Tablonun hücreleri: F, W, F/W, p (taban), h ve V. Tuval aynı metinleri yazar.
    const cells = {
      force: readoutCells(page, 'Tabandaki kuvvet F'),
      weight: readoutCells(page, 'Ağırlık W (terazi)'),
      forceRatio: readoutCells(page, 'F/W'),
      volume: readoutCells(page, 'Hacim V'),
      h: readoutCells(page, 'Taban').nth(0),
      pBottom: readoutCells(page, 'Taban').nth(1),
    };
    const shown: string[] = [];
    for (const [id, cell] of Object.entries(cells)) {
      // Hücre de modelin o durumdaki yazımıdır.
      await expect(cell, `${where}: ${id}`).toHaveText(valueIn(state, id));
      shown.push((await cell.textContent()) ?? '');
    }
    await expect.poll(canvasTexts, { message: where }).toEqual(expect.arrayContaining(shown));
    // Her değer kendi çağrısıyla yazılır; simgesi ("F = ") ayrı bir çağrıdır.
    expect(await canvasTexts(), where).toEqual(expect.arrayContaining(['F = ', 'W = ', 'F/W = ', 'h = ', 'V = ', '1 atm']));
  }

  // Değerler terimlerinin rengindedir: kuvvet ve basınç mavi, derinlik yeşil.
  const frame = await recordedFrame(page);
  const colourOf = (text: string) => frame.texts.find((item) => item.text === text)?.color;
  expect(colourOf('F = ')).toBe('#6aa8ff'); // --c-static
  expect(colourOf('h = ')).toBe('#5fd38d'); // --c-elevation
});

test('üst bölümün kesiti değişirken basınç üçgeni, F sütunu ve altındaki satırlar pikseli pikseline yerinde durur; W sütunu değişir', async ({
  page,
}) => {
  await openGateAfterDemo(page);
  const layout = await layoutOf(page);
  const force = solve(WATER).bottomForce;
  const read = async () => ({
    chart: await chartRegion(page, layout),
    forceBar: await columnWithRows(page, layout, layout.forceBarX),
    weightBar: await columnRegion(page, layout, layout.weightBarX),
  });

  // Okunan bölgeler boş değildir: üçgen mavi, F sütunu mavi, W sütunu gridir.
  const wedgeFoot = wedgeWidth(solve(WATER).bottomGauge, layout);
  expect(isStaticBlue(await pixelAt(page, layout.forceBarX + layout.barWidth / 2, layout.baseY - 4))).toBe(true);
  expect(isGrey(await pixelAt(page, layout.weightBarX + layout.barWidth / 2, layout.baseY - 4))).toBe(true);
  expect((await pixelAt(page, layout.wedgeX + wedgeFoot / 2, layout.baseY - 4))[3]).toBe(255);
  expect((await dimensionRow(page, layout)).some(isGreenLine)).toBe(true);

  const reference = await read();
  const weights = new Set([reference.weightBar]);
  let previous = reference.weightBar;
  // Kaydırıcının bütün aralığı: en ince boru, dar boru, dik çeperli depo, geniş hazne, en geniş hazne.
  for (const a2 of [0.1, 1, 2, 3.3, 4.5]) {
    await areaSlider(page).fill(String(a2));
    await expect(readoutCells(page, 'Hacim V')).toHaveText(valueIn({ ...WATER, a2 }, 'volume'));
    // Her kesitin W sütunu bir öncekinden başkadır: yeni kare çizilene dek beklenir. Değişmeyen
    // bölgeler ancak yeni kare okunduktan sonra karşılaştırılır; eski kare onları da "aynı" gösterirdi.
    await expect.poll(async () => (await read()).weightBar, { message: `A₂ = ${a2}: W sütunu yeni kareyle değişir` }).not.toBe(previous);
    const now = await read();
    previous = now.weightBar;
    expect(now.chart, `A₂ = ${a2}: B bölgesi`).toBe(reference.chart);
    expect(now.forceBar, `A₂ = ${a2}: F sütunu`).toBe(reference.forceBar);
    weights.add(now.weightBar);
  }
  // Her kesitte başka bir W sütunu çizildi (0,2; 0,1; 1; 2; 3,3; 4,5 m²).
  expect(weights.size).toBe(6);

  // Sıvı yüksekliği ise ikisini de değiştirir: üçgen büyür, F sütunu eski tepesinin üstüne uzar.
  await areaSlider(page).fill(String(WATER.a2));
  await expect.poll(read).toEqual(reference);
  const aboveForce = () =>
    readPixels(page, layout.forceBarX + 1, layout.baseY - barHeight(force, layout) - 3, layout.barWidth - 2, 1);
  expect(share(await aboveForce(), isStaticBlue)).toBe(0);
  await levelSlider(page).fill('9');
  await expect(readoutCells(page, 'Taban').nth(0)).toHaveText(valueIn({ ...WATER, h: 9 }, 'h'));
  await expect.poll(async () => share(await aboveForce(), isStaticBlue)).toBe(1);
  const raised = await read();
  expect(raised.chart).not.toBe(reference.chart);
  expect(raised.weightBar).not.toBe(reference.weightBar);
});

test('basınç üçgeninin ucu ve sütunların tepesi modelin verdiği yerdedir', async ({ page }) => {
  await openGateAfterDemo(page);
  const layout = await layoutOf(page);
  for (const state of [WATER, { fluid: 'gasoline', h: 10, a2: 0.1 }, { fluid: 'water', h: 12, a2: 4.5 }] satisfies HydrostaticParams[]) {
    await setState(page, state);
    await expect(readoutCells(page, 'Ağırlık W (terazi)')).toHaveText(valueIn(state, 'weight'));
    const result = solve(state);
    const where = JSON.stringify(state);

    // Üçgenin tabandaki genişliği taban basıncıdır: ucunun 2 px içi dolu, 2 px dışı boş.
    const foot = layout.wedgeX + wedgeWidth(result.bottomGauge, layout);
    expect((await pixelAt(page, foot - 3, layout.baseY - 1.5))[3], `${where}: üçgenin içi`).toBeGreaterThan(200);
    expect(isStaticBlue(await pixelAt(page, foot + 3, layout.baseY - 1.5)), `${where}: üçgenin dışı`).toBe(false);

    // F sütunu: tepesinin 2 px altı baştan sona mavi, 2 px üstüne hiçbir şey çizilmez.
    const row = (left: number, y: number) => readPixels(page, left + 1, y, layout.barWidth - 2, 1);
    const forceTop = layout.baseY - barHeight(result.bottomForce, layout);
    expect(share(await row(layout.forceBarX, forceTop + 2), isStaticBlue), `${where}: F sütununun içi`).toBe(1);
    expect(share(await row(layout.forceBarX, forceTop - 2), isPainted), `${where}: F sütununun üstü`).toBe(0);
    // W sütunu: dolu gri kısmı F ile W'den küçüğüne kadar; fark taralı olarak büyüğüne kadar uzanır.
    const [low, high] = [Math.min(result.bottomForce, result.weight), Math.max(result.bottomForce, result.weight)];
    const solidTop = layout.baseY - barHeight(low, layout);
    const columnTop = layout.baseY - barHeight(high, layout);
    expect(share(await row(layout.weightBarX, solidTop + 2), isGrey), `${where}: W sütununun dolu kısmı`).toBe(1);
    expect(share(await row(layout.weightBarX, columnTop + 2), isPainted), `${where}: W sütununun tepesi`).toBe(1);
    expect(share(await row(layout.weightBarX, columnTop - 2), isPainted), `${where}: W sütununun üstü`).toBe(0);
  }
});

test('basınç işaretleri: tabanda her durumda üç ok; dar bölümde tavana yukarı, geniş bölümde basamağa aşağı', async ({
  page,
}) => {
  await recordCanvas(page);
  await openGateAfterDemo(page);
  const layout = await layoutOf(page);
  const roofY = levelToY(layout, HYDRO_BODY_HEIGHT_M);
  const body = areaToWidth(layout, HYDRO_BASE_AREA_M2) / 2;

  /** Durumun çizildiği karedeki ok uçları; tabandakiler ve yatay çeperdekiler ayrı. */
  const headsIn = async (state: HydrostaticParams) => {
    await setState(page, state);
    const drawn = valueIn(state, 'volume');
    await expect.poll(async () => (await recordedFrame(page)).texts.map((item) => item.text)).toContain(drawn);
    const heads = arrowHeads(await recordedFrame(page));
    return {
      base: heads.filter((head) => Math.abs(head.tipY - layout.baseY) < 0.01),
      wall: heads.filter((head) => Math.abs(head.tipY - roofY) < 0.01),
      count: heads.length,
    };
  };

  for (const a2 of [0.1, 0.2, 1, 2, 3.3, 4.5]) {
    const { base, wall, count } = await headsIn({ ...WATER, a2 });
    const where = `A₂ = ${a2} m²`;
    // Sıvı tabanı aşağı iter: eksende ve iki yanda, tabanın içinde.
    expect(base.map((head) => head.direction), where).toEqual(['down', 'down', 'down']);
    expect(base.map((head) => Math.round(head.x - layout.axisX)), where).toEqual([-Math.round(0.8 * body), 0, Math.round(0.8 * body)]);
    expect(count, where).toBe(base.length + wall.length);

    const upper = areaToWidth(layout, a2) / 2;
    if (a2 === HYDRO_BASE_AREA_M2) {
      // Dik çeperli depoda yatay çeper yoktur.
      expect(wall, where).toEqual([]);
      continue;
    }
    // Dar bölümde sıvı tavanı yukarı, geniş bölümde basamağı aşağı iter; işaret iki yanda birer tanedir.
    expect(wall.map((head) => head.direction), where).toEqual(a2 < HYDRO_BASE_AREA_M2 ? ['up', 'up'] : ['down', 'down']);
    for (const head of wall) {
      const offset = Math.abs(head.x - layout.axisX);
      expect(offset, where).toBeGreaterThan(Math.min(body, upper));
      expect(offset, where).toBeLessThan(Math.max(body, upper));
    }
    expect((wall[0]?.x ?? 0) + (wall[1]?.x ?? 0), where).toBeCloseTo(2 * layout.axisX, 6);
  }

  // Sıvı gövdenin tavanına yeni ulaşmışken basamağın üstünde oka yer yoktur; tabandakiler durur.
  const shallow = await headsIn({ fluid: 'water', h: 1.1, a2: 4.5 });
  expect(shallow.base).toHaveLength(3);
  expect(shallow.wall).toEqual([]);
});

test('sabitlenen terimin katmanı parlak kalır, ötekiler solar; tutamaç sıvı sütunuyla birlikte davranır', async ({ page }) => {
  await openGateAfterDemo(page);
  const layout = await layoutOf(page);
  const forceBar = () => pixelAt(page, layout.forceBarX + layout.barWidth / 2, layout.baseY - 4);
  const weightBar = () => pixelAt(page, layout.weightBarX + layout.barWidth / 2, layout.baseY - 4);
  const dimension = () => dimensionRow(page, layout);
  const handle = page.locator('.handle');
  const pin = async (kind: string) => {
    const toggle = page.locator(`#formul button[data-hl-toggle="${kind}"]`);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  };

  expect(isStaticBlue(await forceBar())).toBe(true);
  expect(isGrey(await weightBar())).toBe(true);
  expect((await dimension()).some(isGreenLine)).toBe(true);

  // Vurgu çizime bir kare sonra, tutamacın solması da CSS geçişiyle ulaşır: her okuma durumu bekler.
  // Basınç: sıvı, üçgen ve F sütunu parlak; W sütunu, ölçü çizgisi ve tutamaç soluk (alfa 0,2).
  await pin('static');
  await expect.poll(async () => (await weightBar())[3]).toBeLessThan(80);
  await expect.poll(async () => isStaticBlue(await forceBar())).toBe(true);
  await expect.poll(async () => (await dimension()).every((pixel) => pixel[3] < 80)).toBe(true);
  await expect(handle).toHaveCSS('opacity', '0.2');

  // Sıvı sütunu: ölçü çizgisi ve tutamaç parlak; iki sütun da soluk.
  await pin('elevation');
  await expect.poll(async () => (await forceBar())[3]).toBeLessThan(80);
  await expect.poll(async () => (await dimension()).some(isGreenLine)).toBe(true);
  await expect.poll(async () => (await weightBar())[3]).toBeLessThan(80);
  await expect(handle).toHaveCSS('opacity', '1');
});
