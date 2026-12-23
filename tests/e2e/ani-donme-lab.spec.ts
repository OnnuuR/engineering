import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/instantcenter/geometry';
import { LEGEND } from '@/components/sims/instantcenter/renderer';
import { readoutRows, speedTexts, stageLabel, statusLines, summaryText } from '@/components/sims/instantcenter/text';
import { instantcenterSim, type InstantcenterParams } from '@/lib/sim/instantcenter.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Rgba } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { ANI_DONME } from './support/pages/ani-donme-merkezi';
import { applyWideText } from './support/wide-text';

/**
 * Ani dönme merkezi görünümünün yalnızca tarayıcıda görülen yanları. İzlerin, okların ve doğruların boyu ve yönü,
 * yazıların bütün ızgarada çakışmaması birim testlerindedir (`tests/unit/instantcenter-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const solve = (state: InstantcenterParams) => instantcenterSim.solve({ ...state });
const cellsOf = (state: InstantcenterParams) => readoutRows(solve(state), false).flatMap(({ distance, speed }) => [distance, speed].map(squash));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const set = async (page: Page, { omega, v, phi }: InstantcenterParams) => {
  for (const [index, value] of [omega, v, phi].entries()) await slider(page, ANI_DONME, index).fill(String(value));
};
const END: InstantcenterParams = { omega: 10, v: 5, phi: 90 };
const HIDE = "C'yi ve okları gizle";
const SHOW = "C'yi ve okları göster";

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, ANI_DONME);
  // Gösteri sonu, en uzun oklar, C göbeğin dibinde, C çizimin altında, dönmeyen teker, P ile C aynı yerde.
  const states: InstantcenterParams[] = [
    END,
    { omega: 16, v: 6, phi: 45 },
    { omega: 16, v: 1, phi: 330 },
    { omega: 4, v: 5, phi: 165 },
    { omega: 0, v: 6, phi: 270 },
    { omega: 12, v: 6, phi: 180 },
  ];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await set(page, state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(cellsOf(state));
      await canvas(page).scrollIntoViewIfNeeded();
      const lines = [...statusLines(state, solve(state)), ...speedTexts(solve(state)), 'G', 'P'].map(squash);
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(lines));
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

test('iki görev: gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet her kontrolü izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, ANI_DONME);
  const [omega, v, phi] = [0, 1, 2].map((index) => slider(page, ANI_DONME, index)) as [ReturnType<typeof slider>, ReturnType<typeof slider>, ReturnType<typeof slider>];
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: typeof omega, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (n: number) => box.x + 8 + ((n - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // İkinci görev: P değme noktasına iner. Birincisi: göbek yavaşlar, C tekerin içine çıkar.
  await drag(phi, 180);
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await expect(phi).toHaveAttribute('aria-valuetext', '180°, yere değen noktada');
  await drag(v, 2);
  await expect(taskState(page, 0)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan (teker kilitli).
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, ANI_DONME);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(omega).toHaveAttribute('aria-valuetext', 'sıfır, teker dönmüyor');
  const press = async (target: typeof omega, key: string, times = 1) => {
    await target.focus();
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  await press(omega, 'End');
  await press(v, 'ArrowLeft', 2);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  const status = page.locator('.view > [role="status"]');
  const says = async (state: InstantcenterParams) => expect(status).toHaveText(summaryText(state, solve(state), false));
  await says({ omega: 16, v: 4, phi: 90 });
  await press(omega, 'ArrowLeft', 8);
  await press(phi, 'ArrowRight', 3);
  await expect(taskState(page, 1)).toHaveText('✓');
  await says({ omega: 8, v: 4, phi: 135 });
  await v.fill('6');
  await says({ omega: 8, v: 6, phi: 135 });
});

test('kilitli kapıda bulanıklık, C, ok ve değer yok; kapıdan sonra durağan karede üst yarı bulanık, alt yarı nettir; düğme işaretleri kaldırır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(ANI_DONME.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const l = computeLayout(width, height);
  const rgb = async (name: string, property: 'backgroundColor' | 'borderTopColor') =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el, key) => getComputedStyle(el)[key], property)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [orange, pink] = [await rgb('speed', 'backgroundColor'), await rgb('center', 'borderTopColor')];
  /** Tekerin çizildiği alanda (yazı satırları dışında) lejantın iki renginin piksel sayısı */
  const counts = async () => {
    const pixels = await readPixels(page, 0, l.hub[1] - 1.05 * l.radius, width, 2.15 * l.radius);
    return [orange, pink].map((color) => pixels.filter((p) => p[3] > 200 && Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 30).length);
  };
  /** Göbeğin üstünde ve altında, tellerin geçtiği iki şeridin en parlak pikseli */
  const brightest = async () => {
    const strip = async (side: number) => {
      const pixels: Rgba[] = await readPixels(page, l.hub[0] - 0.55 * l.radius, l.hub[1] + side * 0.75 * l.radius - 2, 1.1 * l.radius, 4);
      return Math.max(...pixels.filter((p) => p[3] > 0).map((p) => (Math.min(p[0], p[1], p[2]) * p[3]) / 255));
    };
    return [await strip(-1), await strip(1)] as const;
  };
  await expect.poll(async () => (await brightest())[1]).toBeGreaterThan(200);
  const sharp = await brightest();
  expect(Math.abs(sharp[0] - sharp[1]), `kilitliyken üst ${sharp[0]}, alt ${sharp[1]}`).toBeLessThan(12);
  expect(await counts()).toEqual([0, 0]);
  expect(await drawn(page)).toEqual([]);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /tahminden sonra görünür\.$/);
  await expect(page.locator('.toolbar').getByRole('button', { name: HIDE, includeHidden: true })).toHaveCount(0);
  // Yönerge netliğe değil, boyu sürati söyleyen izlere baktırır: hızlı giden tel de net görünebilir (birim testi).
  await expect(page.locator('.toolbar p')).toHaveText('Kaydırıcıları oynat, tel uçlarının izini izle.');

  await predictOn(page, ANI_DONME);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, ANI_DONME)).toHaveValue('10');
  await expect.poll(() => drawn(page)).toEqual(['kaymadan yuvarlanma', 'C: göbeğin 0,50 m altında', 'üst 10,0 m/s', 'göbek 5,0 m/s', 'P 7,1 m/s', 'alt 0,0 m/s', 'ω', 'C', 'G', 'P']);
  expect(await tableOf(page)).toEqual(cellsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(END, solve(END), false, true));
  const [arrows, marks] = (await counts()) as [number, number];
  // Üst, göbek ve P okları (birlikte 2,2 yarıçap) 3 px, hıza dik iki doğru (3,4 yarıçap) 1,5 px kalındır.
  expect(arrows).toBeGreaterThan(2.2 * l.radius * 2);
  expect(marks).toBeGreaterThan(3.4 * l.radius * 0.75);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, width, height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, width, height)).toBe(still);

  // Düğme yalnızca çizimi değiştirir: C, doğrular ve oklar gider; fotoğraf, P ve okumalar kalır.
  await page.locator('.toolbar').getByRole('button', { name: HIDE, exact: true }).click();
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['kaymadan yuvarlanma', 'üst 10,0 m/s', 'göbek 5,0 m/s', 'P 7,1 m/s', 'alt 0,0 m/s', 'P']);
  const [left, none] = await counts();
  expect(none).toBe(0);
  expect(left).toBeLessThan(arrows / 3);
  expect(await tableOf(page)).toEqual(cellsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(END, solve(END), false, false));
  const [upper, lower] = await brightest();
  expect(lower, `üst ${upper}, alt ${lower}`).toBeGreaterThan(1.4 * upper);
  await page.locator('.toolbar').getByRole('button', { name: SHOW, exact: true }).click();
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => digestPixels(page, 0, 0, width, height)).toBe(still);
});
