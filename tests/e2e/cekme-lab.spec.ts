import { expect, test, type Page } from './support/test';
import { computeLayout, place, strainX } from '@/components/sims/tensile/geometry';
import { BAND, collisions } from '@/components/sims/tensile/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/tensile/text';
import { tensileSim, type TensileParams } from '@/lib/sim/tensile.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openAdvanced, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { TENSILE, pick } from './support/pages/gerilme-sekil-degistirme-egrisi';
import { applyWideText } from './support/wide-text';

/**
 * Çekme görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim
 * testlerindedir (`tests/unit/tensile-view.test.ts`).
 */
const release = (page: Page) => slider(page, TENSILE, 0);
const pull = (page: Page) => slider(page, TENSILE, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const VIEW = { near: 'Akma yakını', whole: 'Bütün eğri' } as const;
const MATERIAL = { aluminium: /^Alüminyum/, steel: /^Çelik/, strong: /^Yüksek dayanımlı/ } as const;

/** Gösteri sonu, iki akma yazısının üst üste geldiği çekme, sağ kenar, tepe, boyun ve kopma. */
const STATES: readonly TensileParams[] = [
  { view: 'near', pull: 1.5, release: 100, material: 'aluminium' },
  { view: 'near', pull: 0.6, release: 40, material: 'aluminium' },
  { view: 'near', pull: 2, release: 100, material: 'strong' },
  { view: 'whole', pull: 16, release: 0, material: 'aluminium' },
  { view: 'whole', pull: 20, release: 50, material: 'strong' },
  { view: 'whole', pull: 26, release: 0, material: 'steel' },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, eğriye ve çubuğa binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, TENSILE);
  await openAdvanced(page);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await pick(page, VIEW[state.view]);
      await pick(page, MATERIAL[state.material]);
      await pull(page).fill(String(state.pull));
      await release(page).fill(String(state.release));
      const q = tensileSim.solve({ ...state });
      const rows = readoutRows(state, q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const [status, stress, , elastic, permanent, first, again, ultimate, real] = rows;
      const shown = [
        status, ...(q.broken ? [] : [stress]),
        ...(state.view === 'near' ? [`akma ${first}`, `yeni akma ${again}`, `kalıcı ${permanent}`, `elastik ${elastic}`] : [`çekme dayanımı ${ultimate}`, q.broken ? `kalıcı ${permanent}` : `gerçek gerilme ${real}`]),
      ];
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(shown));
      const { width, height } = await sizeOf(page);
      const { texts } = await recordedFrame(page);
      expect(collisions(computeLayout(width, height, state.view), sceneState(state, q, false), texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: çekme fareyle, bakış ve boyun klavyeyle; kopan çubuk saymaz, özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, TENSILE);
  await expect.poll(async () => (await tableOf(page)).slice(0, 5)).toEqual(['yük yok', '0 MPa', '%1,02', '%0,00', '%1,02']);

  await pull(page).scrollIntoViewIfNeeded();
  const box = (await pull(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + (value / 2) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(1.5), y);
  await page.mouse.down();
  await page.mouse.move(at(0.94), y, { steps: 6 });
  await page.mouse.up();
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Bakış değişince deney baştan başlar: aynı %1,5, yük üstünde.
  await page.getByRole('radio', { name: 'Akma yakını' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Bütün eğri' })).toBeChecked();
  await expect(pull(page)).toHaveValue('1.5');
  await expect(release(page)).toHaveValue('0');
  await pull(page).focus();
  await page.keyboard.press('End');
  await expect(page.locator('.alerts .alert')).toContainText('Çubuk boyundan koptu');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.alerts .alert')).toHaveCount(0);
  await expect.poll(async () => (await tableOf(page)).filter((_, i) => [0, 1, 7, 8].includes(i))).toEqual(['boyun veriyor', '355 MPa', '417 MPa', '578 MPa']);
  await expect(taskState(page, 1)).toHaveText('✓');
  const state: TensileParams = { view: 'whole', pull: 25.5, release: 0, material: 'aluminium' };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(state, tensileSim.solve({ ...state }), false));
});

test('kilitli kapıda iniş yolu, kalıcı pay ve değer yok; açılınca gösteri sonu durağan bir karedir, iki paralel çizginin arası boyalıdır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(TENSILE.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['0', '0,5', '1', '1,5', '2', '0', '200', '400', '600', 'σ (MPa)', 'ε %']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d|paralel|yeni/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height, 'near');
  const end = tensileSim.solve({ view: 'near', pull: 1.5, release: 100, material: 'aluminium' });
  /** İniş yolunun ortasında mavi, eksenin üstünde ve çubukta pembe pikseller */
  const [x, y] = place(l, [(1.5 + (end.permanent as number)) / 2, (end.reyield as number) / 2]);
  const count = async (box: readonly [number, number, number, number], test: (r: number, g: number, b: number) => boolean) =>
    (await readPixels(page, ...box)).filter(([r, g, b]) => test(r!, g!, b!)).length;
  const blue = () => count([Math.round(x) - 6, Math.round(y) - 6, 12, 12], (r, g, b) => b > 200 && b > r + 60 && g > 100);
  const pink = (top: number, h: number) => count([Math.ceil(l.plot.x) + 8, Math.round(top), Math.floor(strainX(l, end.permanent as number) - l.plot.x) - 20, h], (r, g, b) => r > 200 && g < 150 && b > 140);
  const marks = async () => [await blue(), await pink(l.plot.bottom - BAND + 2, 2), await pink(l.bar.top + 6, 2)] as const;
  expect(await marks()).toEqual([0, 0, 0]);

  await predictOn(page, TENSILE);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(release(page)).toHaveValue('100');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['yük yok', 'akma 280 MPa', 'yeni akma 337 MPa', 'kalıcı uzama', 'kalıcı %1,02', 'elastik %0,00', '0 MPa']));
  const [path, gap, bar] = await marks();
  expect(path).toBeGreaterThan(20);
  // Boşluk telefonda 100 pikselden geniştir ve iki yerde de (eksen, çubuk) baştan başa boyalıdır.
  for (const painted of [gap, bar]) expect(painted).toBeGreaterThan(200);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);

  // Kapının sorduğu yeniden çekme denenebilir: yolu ekranda yazar, izlenince aynı çubuk bırakıldığı gerilmede akar.
  await expect(page.locator('.controls').getByText('Aynı çubuğu yeniden çekmek için yükün bırakılan payını azalt.')).toBeVisible();
  await release(page).fill('0');
  await expect.poll(async () => (await tableOf(page)).filter((_, i) => [0, 1, 4, 6].includes(i))).toEqual(['akıyor', '337 MPa', '%1,02', '337 MPa']);
});
