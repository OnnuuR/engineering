import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/rankine/geometry';
import { collisions } from '@/components/sims/rankine/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/rankine/text';
import { rankineSim, type RankineParams } from '@/lib/sim/rankine.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { RANKINE } from './support/pages/rankine-cevrimi';
import { applyWideText } from './support/wide-text';

/**
 * Rankine görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim
 * testlerindedir (`tests/unit/rankine-view.test.ts`).
 */
const condenser = (page: Page) => slider(page, RANKINE, 0);
const inlet = (page: Page) => slider(page, RANKINE, 1);
const boiler = (page: Page) => slider(page, RANKINE, 2);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

/** Gösteri sonu; en geniş çevrim; en dar çevrim, sıcak kondenser; en yüksek verim. */
const STATES: ReadonlyArray<RankineParams> = [
  { pb: 3, t3: 350, pk: 10 },
  { pb: 3, t3: 550, pk: 75 },
  { pb: 14, t3: 350, pk: 75 },
  { pb: 14, t3: 550, pk: 5 },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, eğrilere ve oklara binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, RANKINE);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await condenser(page).fill(String(state.pk));
      await inlet(page).fill(String(state.t3));
      await boiler(page).fill(String(state.pb));
      const q = rankineSim.solve({ ...state });
      const rows = readoutRows(q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const [efficiency, carnot, x4, wt, wp, qin, qout, tm, tk] = rows;
      await expect
        .poll(() => drawn(page), { message: where })
        .toEqual(expect.arrayContaining([efficiency, carnot, `x₄ ${x4!.slice(0, 4)}`, `w_t ${wt}`, `w_p ${wp}`, `q_g ${qin}`, `q_ç ${qout}`, tm, tk, '1, 2']));
      const size = await sizeOf(page);
      const { texts } = await recordedFrame(page);
      expect(collisions(computeLayout(size.width, size.height), sceneState(state, q, false), texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: kazan ve kondenser klavyeyle, sıcaklık fareyle; özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, RANKINE);
  await expect(condenser(page)).toHaveValue('10');
  await expect.poll(async () => (await tableOf(page)).slice(0, 3)).toEqual(['%33,4', '%48,8', '0,81 (kanat aşınır)']);

  // Basınç en üste: verim artar, çıkış ıslanır; tek kol görevi bitirmez.
  await boiler(page).focus();
  await page.keyboard.press('End');
  await expect(boiler(page)).toHaveValue('14');
  await expect.poll(async () => (await tableOf(page)).slice(0, 3)).toEqual(['%38,5', '%48,8', '0,65 (kanat aşınır)']);
  await expect(taskState(page, 0)).not.toHaveText('✓');

  await inlet(page).scrollIntoViewIfNeeded();
  const box = (await inlet(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value - 350) / 200) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(350), y);
  await page.mouse.down();
  await page.mouse.move(at(550) + 4, y, { steps: 6 });
  await page.mouse.up();
  await expect(inlet(page)).toHaveValue('550');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  await boiler(page).focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
  await expect(boiler(page)).toHaveValue('6');
  await condenser(page).focus();
  await page.keyboard.press('End');
  await expect(condenser(page)).toHaveValue('75');
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(rankineSim.solve({ pb: 6, t3: 550, pk: 75 }), false));
});

test('kilitli kapıda çevrim, enerji oku ve değer yok; açılınca gösteri sonu durağan bir karedir ve pompanın oku kıl gibidir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(RANKINE.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['T', '0 °C', 's', 'kazan', 'türbin', 'kondenser', 'pompa', '3', '1', '2', '4']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  const { kazan, pompa, türbin } = l.scheme.boxes;
  /** Bir elemanın dışındaki ok şeridinde, okun ortasındaki dikey kesitte boyalı pikseller */
  const column = async (x: number, box: typeof kazan) => (await readPixels(page, x, box.y, 1, box.h)).filter(([r, g, b]) => Math.max(r!, g!, b!) > 80).length;
  const flows = async () => [await column(l.scheme.left + 6, kazan), await column(l.scheme.left + 6, pompa), await column(türbin.x + türbin.w + 6, türbin)];
  expect(await flows()).toEqual([0, 0, 0]);

  await predictOn(page, RANKINE);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(condenser(page)).toHaveValue('10');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['350 °C', '46 °C', 'w_p 3,0 kJ/kg', 'w_t 980 kJ/kg', '%33,4']));
  const [qin, wp, wt] = (await flows()) as [number, number, number];
  expect(wt).toBeGreaterThanOrEqual(11);
  expect(qin).toBeGreaterThan(2.5 * wt);
  expect(wp).toBeLessThan(wt / 3);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
});
