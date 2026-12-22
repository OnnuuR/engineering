import { expect, test, type Page } from './support/test';
import { computeLayout, motionAt, stillAngle } from '@/components/sims/resonance/geometry';
import { LEGEND } from '@/components/sims/resonance/renderer';
import { readoutRows } from '@/components/sims/resonance/text';
import { resonanceSim, type ResonanceParams } from '@/lib/sim/resonance.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { REZONANS } from './support/pages/rezonans-ve-faz';
import { applyWideText } from './support/wide-text';

/**
 * Rezonans görünümünün yalnızca tarayıcıda görülen yanları. Yazıların 1311 durumda eğriye, oklara ve kadrana
 * binmemesi, ölçek ve kilit birim testlerindedir (`tests/unit/resonance-view.test.ts`); burada gerçek yazı
 * tipi, iki görev (hareket açık, fare ve klavye) ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const rSlider = (page: Page) => slider(page, REZONANS, 0);
const zetaSlider = (page: Page) => slider(page, REZONANS, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solved = (state: ResonanceParams) => resonanceSim.solve({ ...state });
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const expected = (state: ResonanceParams, locked = false) => readoutRows(solved(state), locked).map((row) => squash(row.value));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = (frame: Frame) => frame.texts.map(({ text }) => squash(text));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, REZONANS);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of [{ r: 3, zeta: 0.1 }, { r: 1, zeta: 0.1 }, { r: 0.1, zeta: 1 }, { r: 3.5, zeta: 0.8 }]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await rSlider(page).fill(String(state.r));
      await zetaSlider(page).fill(String(state.zeta));
      const rows = expected(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(async () => drawn(await recordedFrame(page)), { message: where }).toEqual(expect.arrayContaining([`M = ${rows[0]}`, `φ = ${rows[1]}`]));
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

test('hareket sürer ve duraklatılır; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır', async ({ page }) => {
  test.setTimeout(60_000);
  await openGateAfterDemoOf(page, REZONANS);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  const first = await digest();
  await expect.poll(digest).not.toBe(first);
  await page.getByRole('button', { name: 'Hareketi durdur' }).click();
  await page.waitForTimeout(100);
  const frozen = await digest();
  await page.waitForTimeout(300);
  expect(await digest()).toBe(frozen);
  await page.getByRole('button', { name: 'Hareketi oynat' }).click();

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: ReturnType<typeof rSlider>, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(rSlider(page), 1);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await rSlider(page).fill('1');
  await drag(zetaSlider(page), 0.6);
  await expect(taskState(page, 1)).toHaveText('✓');
  // Özet durulunca okunur ve sönümü de söyler.
  await expect(page.locator('.view > [role="status"]')).toHaveText(/^Frekans oranı 1,00, sönüm oranı 0,\d\d: genlik oranı \d,\d\d, faz açısı 90°; kütle kuvvetin çeyrek tur gerisinde\.$/);

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, REZONANS);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(rSlider(page)).toHaveValue('0.5');
  await rSlider(page).focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  await expect(rSlider(page)).toHaveValue('1');
  await expect(taskState(page, 0)).toHaveText('✓');
  await zetaSlider(page).focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await expect(taskState(page, 1)).toHaveText('✓');
});

test('kilitli kapıda ok, ibre, eğri ve değer yok; kapıdan sonra gösteri sonu durağan karedir ve ibreler zıttır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(REZONANS.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  await expect.poll(async () => (await recordedFrame(page)).texts.length).toBeGreaterThan(0);
  const colorOf = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [force, mass] = [await colorOf('force'), await colorOf('mass')];
  // Bütün tuvali taşımak pahalıdır: her durumda bir kez okunur, iki renk aynı okumadan sayılır.
  const counts = async () => {
    const pixels = await readPixels(page, 0, 0, size.width, size.height);
    return [force, mass].map((color) => pixels.filter((p) => p[3] > 200 && Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 30).length) as [number, number];
  };
  // Kilitliyken bu renkler yalnızca "F", "x" ve eksen adlarındadır; ok, ibre ve eğri birkaç kat fazlasını boyar.
  const locked = await counts();
  expect(locked[0] + locked[1], 'eksen adları çizili').toBeGreaterThan(0);
  expect(drawn(await recordedFrame(page)).filter((text) => text.includes('='))).toEqual([]);
  expect(await tableOf(page)).toEqual(expected({ r: 0.5, zeta: 0.1 }, true));
  expect((await tableOf(page)).slice(0, 2)).toEqual(['—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Okumalar tahminden sonra görünür\.$/);

  await predictOn(page, REZONANS);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(rSlider(page)).toHaveValue('3');
  await expect.poll(async () => drawn(await recordedFrame(page))).toEqual(expect.arrayContaining(['M = 0,12', 'φ = 176°']));
  expect(await tableOf(page)).toEqual(expected({ r: 3, zeta: 0.1 }));
  const open = await counts();
  expect(open[0]).toBeGreaterThan(locked[0] + 100);
  expect(open[1]).toBeGreaterThan(locked[1] + 300);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // Ana etki: rezonansta genlik 390 px telefonda en az 40 px; gösteri sonunda ibreler neredeyse zıt.
  const l = computeLayout(size.width, size.height);
  const motionOf = (state: ResonanceParams) => {
    const q = solved(state);
    const phase = ((q.phase as number) * Math.PI) / 180;
    return motionAt(l, q.ratio as number, phase, stillAngle(phase));
  };
  expect(motionOf({ r: 1, zeta: 0.1 }).envelope).toBeGreaterThanOrEqual(40);
  const end = motionOf({ r: 3, zeta: 0.1 });
  expect(Math.cos(end.forceHand - end.massHand)).toBeLessThan(-0.99);
});
