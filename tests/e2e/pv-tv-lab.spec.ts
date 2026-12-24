import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/phasechange/geometry';
import { collisions } from '@/components/sims/phasechange/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/phasechange/text';
import { phasechangeSim, type PhasechangeParams } from '@/lib/sim/phasechange.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { PHASECHANGE } from './support/pages/pv-ve-tv-diyagramlari';
import { applyWideText } from './support/wide-text';

/**
 * T-v ve P-v görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim
 * testlerindedir (`tests/unit/phasechange-view.test.ts`).
 */
const heat = (page: Page) => slider(page, PHASECHANGE);
const pressure = (page: Page) => slider(page, PHASECHANGE, 1);
const diagram = (page: Page, name: 'T-v' | 'P-v') => page.getByRole('radio', { name });
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const rowsOf = (state: PhasechangeParams) => readoutRows(state, phasechangeSim.solve({ ...state }), false).map((row) => squash(row.value));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, eğrilere, noktaya ve silindire binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, PHASECHANGE);
  const check = async (state: PhasechangeParams, where: string) => {
    const s = sceneState(state, phasechangeSim.solve({ ...state }), false);
    await expect.poll(async () => tableOf(page), { message: where }).toEqual(rowsOf(state));
    await canvas(page).scrollIntoViewIfNeeded();
    const { level, phase, v, mass, volume } = s.texts!;
    await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([level, phase, v, mass, volume].map(squash).concat('v_g')));
    const { width, height } = await sizeOf(page);
    const { texts } = await recordedFrame(page);
    expect(collisions(computeLayout(width, height), s, texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
  };
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const [name, choice] of [['T-v', 'tv'], ['P-v', 'pv']] as const) {
      await diagram(page, name).check({ force: true });
      for (const [p, q] of [[100, 0], [100, 560], [100, 2800], [500, 1700], [1000, 2800]] as const) {
        await pressure(page).fill(String(p));
        await heat(page).fill(String(q));
        await check({ q, p, diagram: choice }, `${name}, ${p} kPa, ${q} kJ/kg${spacing ? ', geniş aralık' : ''}`);
      }
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: ısı fareyle, basınç klavyeyle; piston noktayı izler, özet durumu söyler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, PHASECHANGE);
  await expect.poll(() => tableOf(page)).toEqual(rowsOf({ q: 560, p: 100, diagram: 'tv' }));

  await heat(page).scrollIntoViewIfNeeded();
  const box = (await heat(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + (value / 2800) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(560), y);
  await page.mouse.down();
  await page.mouse.move(at(2470), y, { steps: 6 });
  await page.mouse.up();
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  // Bütün kaynama boyunca sıcaklık gösteri sonundaki gibidir.
  await expect.poll(async () => (await tableOf(page)).slice(0, 2)).toEqual(['su-buhar karışımı', '99,6 °C']);

  // Basınç klavyeyle 800 kPa'ya çıkar: çizgi kısalır, aynı ısı artık daha küçük bir hacimdir.
  await pressure(page).focus();
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
  await expect(pressure(page)).toHaveValue('800');
  await heat(page).fill('2020');
  await heat(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(heat(page)).toHaveValue('2000');
  await expect(taskState(page, 1)).toHaveText('✓');
  const state: PhasechangeParams = { q: 2000, p: 800, diagram: 'tv' };
  expect(await tableOf(page)).toEqual(rowsOf(state));

  // Diyagram seçimi yalnızca çizimi değiştirir; ekran okuyucu özeti yeni diyagramı da söyler.
  await diagram(page, 'P-v').check({ force: true });
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['P 800 kPa', '500', '1000']));
  expect(await tableOf(page)).toEqual(rowsOf(state));
  const shown: PhasechangeParams = { ...state, diagram: 'pv' };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(shown, phasechangeSim.solve({ ...shown }), false));
});

test('kilitli kapıda yol, buhar ve değer yok; açılınca gösteri sonu durağan bir karedir: buhar kütlede dar, hacimde boydan boya', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(PHASECHANGE.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['0', '50', '100', '150', '200', '0', '0,5', '1,0', '1,5', '2,0', 'T (°C)', 'v (m³/kg)', 'Kütle', 'Hacim']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d|buhar|karışım/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  /** Şeridin ortasındaki satırda açık renkli (buhar) ve mavi (su) piksellerin payı */
  const split = async ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => {
    const pixels = await readPixels(page, x + 2, Math.round(y + h / 2), w - 4, 1);
    const share = (test: (pixel: number[]) => boolean) => pixels.filter((pixel) => test([...pixel])).length / pixels.length;
    return { steam: share(([r, g, b]) => Math.min(r!, g!, b!) > 130), water: share(([r, , b]) => r! < 80 && b! > 150) };
  };
  const cylinder = { ...l.cylinder, w: 20 };
  for (const part of [l.bands.mass, l.bands.volume, cylinder]) expect(await split(part)).toEqual({ steam: 0, water: 0 });

  await predictOn(page, PHASECHANGE);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(heat(page)).toHaveValue('560');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['T 99,6 °C', 'karışım', 'v 0,171 m³/kg', 'Kütle: buhar %10,0 (x 0,10)', 'Hacim: buhar %99,5']));
  const [mass, volume] = [await split(l.bands.mass), await split(l.bands.volume)];
  expect(mass.steam).toBeGreaterThan(0.05);
  expect(mass.steam).toBeLessThan(0.15);
  expect(mass.water).toBeGreaterThan(0.8);
  expect(volume.steam).toBeGreaterThan(0.97);
  // Silindirin kapalı ucu buharla doludur; piston ondan sonradır.
  expect((await split({ ...cylinder, w: 16 })).steam).toBeGreaterThan(0.9);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
});
