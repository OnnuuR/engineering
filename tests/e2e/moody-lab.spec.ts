import { expect, test, type Page } from './support/test';
import { computeLayout, lensY, place } from '@/components/sims/moody/geometry';
import { collisions } from '@/components/sims/moody/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/moody/text';
import { moodySim, type MoodyParams } from '@/lib/sim/moody.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { MOODY } from './support/pages/reynolds-sayisi-ve-moody-diyagrami';
import { applyWideText } from './support/wide-text';

/**
 * Moody görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim testlerindedir
 * (`tests/unit/moody-view.test.ts`).
 */
const roughness = (page: Page) => slider(page, MOODY);
const speed = (page: Page) => slider(page, MOODY, 1);
const fluid = (page: Page, name: 'Su' | 'Yağ') => page.getByRole('radio', { name });
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const rowsOf = (state: MoodyParams) => readoutRows(moodySim.solve({ ...state }), false).map((row) => squash(row.value));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, eğrilere ve çevrintilere binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, MOODY);
  const states: MoodyParams[] = [
    { fluid: 'yag', v: 1, eps: 0.26 }, { fluid: 'yag', v: 0.5, eps: 0 }, { fluid: 'yag', v: 4, eps: 0.3 },
    { fluid: 'su', v: 4, eps: 0.3 }, { fluid: 'su', v: 2, eps: 0.045 }, { fluid: 'su', v: 0.5, eps: 0 },
  ];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await fluid(page, state.fluid === 'su' ? 'Su' : 'Yağ').check({ force: true });
      await speed(page).fill(String(state.v));
      await roughness(page).fill(String(state.eps));
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const [re, regime, sublayer, , f, , dp] = rows;
      const calm = state.fluid === 'su' ? `viskoz alt tabaka ${sublayer}` : 'çevrinti yok';
      await expect
        .poll(() => drawn(page), { message: where })
        .toEqual(expect.arrayContaining([regime === 'laminer' ? 'Laminer' : 'Türbülanslı', `Δp ${dp}`, `Re ${re}`, `f ${f}`, calm]));
      const { width, height } = await sizeOf(page);
      const { texts } = await recordedFrame(page);
      const scene = sceneState(state, moodySim.solve({ ...state }), false);
      expect(collisions(computeLayout(width, height), scene, texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: yavaş türbülans fareyle, pompa klavyeyle; özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, MOODY);
  await expect.poll(() => tableOf(page)).toEqual(rowsOf({ fluid: 'yag', v: 1, eps: 0.26 }));

  // Yağda hız sonuna dek artsa da akış laminerdir; suda sürgü sola çekilince görev biter.
  await speed(page).fill('4');
  await expect.poll(async () => (await tableOf(page)).slice(0, 2)).toEqual(['2000', 'laminer']);
  await page.locator('.controls label').filter({ hasText: /^Su$/ }).click();
  await expect.poll(async () => (await tableOf(page))[1]).toBe('türbülanslı');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await speed(page).scrollIntoViewIfNeeded();
  const box = (await speed(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value - 0.5) / 3.5) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(4), y);
  await page.mouse.down();
  await page.mouse.move(at(0.7), y, { steps: 6 });
  await page.mouse.up();
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Klavye: hız 2,5 m/s'ye çıkınca paslı boru 15 kPa'yı aşar; pürüz sıfıra inince pompa yeter.
  await speed(page).fill('2.4');
  await speed(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await tableOf(page)).at(-1)).toBe('19,7 kPa');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await roughness(page).focus();
  await page.keyboard.press('Home');
  await expect.poll(async () => (await tableOf(page)).at(-1)).toBe('10,7 kPa');
  await expect(taskState(page, 1)).toHaveText('✓');
  const state: MoodyParams = { fluid: 'su', v: 2.5, eps: 0 };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(state, moodySim.solve({ ...state }), false));
});

test('kilitli kapıda akış, eğri ve değer yok; açılınca gösteri sonu durağan bir karedir: büyük çakıllar sakin akışın içinde', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(MOODY.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect
    .poll(() => drawn(page))
    .toEqual(['mm', '0', '0,1', '0,2', '0,3', '0,4', 'boru duvarı', 'f', '0,01', '0,03', '0,1', '0,3', '10²', '10³', '10⁴', '10⁵', '10⁶', 'Re']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d|laminer|çevrinti|sakin/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  const middle = l.lens.x + l.lens.w / 2;
  /** Ortalama renk: çakılın 0,2 mm'deki gövdesi, sakin akış (iki katman arası) ve noktanın yeri */
  const colors = async () => {
    const [x, y] = place(l, 500, 0.128);
    const spots = [[middle, lensY(l, 0.2)], [middle, lensY(l, 0.45)], [x, y]] as const;
    return Promise.all(
      spots.map(async ([px, py]) => {
        const pixels = await readPixels(page, Math.round(px) - 2, Math.round(py) - 2, 4, 4);
        return [0, 1, 2].map((channel) => Math.round(pixels.reduce((sum, pixel) => sum + pixel[channel]!, 0) / pixels.length));
      }),
    );
  };
  const dark = (rgb: number[]) => Math.max(...rgb) < 70;
  expect((await colors()).map(dark)).toEqual([true, true, true]);

  await predictOn(page, MOODY);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(roughness(page)).toHaveValue('0.26');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['Laminer', 'Δp 11,5 kPa', 'çevrinti yok', '64/Re', 'Re 500', 'f 0,128']));
  const [stone, calm, point] = (await colors()) as [number[], number[], number[]];
  expect(Math.min(...stone)).toBeGreaterThan(120);
  expect(calm[2]! - calm[0]!).toBeGreaterThan(40);
  expect(point[0]! - point[2]!).toBeGreaterThan(100);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
});
