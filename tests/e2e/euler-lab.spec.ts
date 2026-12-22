import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/buckling/geometry';
import { collisions } from '@/components/sims/buckling/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/buckling/text';
import { bucklingSim, type BucklingParams } from '@/lib/sim/buckling.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openAdvanced, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { EULER, pickOption } from './support/pages/euler-burkulmasi';
import { applyWideText } from './support/wide-text';

/**
 * Burkulma görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri bütün
 * kolonlarda birim testlerindedir (`tests/unit/buckling-view.test.ts`).
 */
const load = (page: Page) => slider(page, EULER, 0);
const length = (page: Page) => slider(page, EULER, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const LABEL: Record<string, string> = {
  pinned: 'İki ucu mafsallı', cantilever: 'Bir ucu serbest', fixedPinned: 'Ankastre ve mafsallı', fixed: 'İki ucu ankastre',
  round: 'Çubuk, Ø20\u202fmm', flat: 'Lama, 40 × 8\u202fmm', strong: 'Çelik, 500\u202fMPa', steel: 'Çelik, 250\u202fMPa', aluminium: 'Alüminyum, 250\u202fMPa',
};

/** Gösteri sonu, burkulmuş en uzun konsol, iki yazının yan yana geldiği yük, ezilmiş bodur kolon, en küçük kritik yük. */
const STATES: ReadonlyArray<BucklingParams> = [
  { load: 14, length: 1, ends: 'pinned', section: 'round', material: 'strong' },
  { load: 80, length: 2, ends: 'cantilever', section: 'round', material: 'strong' },
  { load: 70, length: 0.9, ends: 'fixed', section: 'round', material: 'steel' },
  { load: 80, length: 0.5, ends: 'fixed', section: 'round', material: 'steel' },
  { load: 0, length: 2, ends: 'cantilever', section: 'flat', material: 'aluminium' },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, kolona ve göstergeye binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, EULER);
  await openAdvanced(page);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      for (const id of ['ends', 'section', 'material'] as const) await pickOption(page, LABEL[state[id]]!);
      await length(page).fill(String(state.length));
      await load(page).fill(String(state.load));
      const q = bucklingSim.solve({ ...state });
      const rows = readoutRows(q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const s = sceneState(state, q, false);
      const drawn = async () => (await recordedFrame(page)).texts.map((text) => squash(text.text));
      await expect.poll(drawn, { message: where }).toEqual(expect.arrayContaining([squash(s.texts.load), squash(s.texts.effective)]));
      // Göstergedeki iki yük tablonun ilk ve son satırıdır; bodur kolonda kritik yük yazılmaz.
      expect(await drawn(), where).toEqual(expect.arrayContaining([rows.at(-1), ...(q.stocky ? [] : [rows[0]])]));
      const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
      const { texts } = await recordedFrame(page);
      expect(collisions(computeLayout(size.width, size.height), s, texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(texts.filter((text) => text.squeezed), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: yük fareyle ve klavyeyle, uçlar klavyeyle; ekran okuyucu özeti izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, EULER);
  await expect(load(page)).toHaveValue('14');
  await expect.poll(async () => (await tableOf(page)).slice(0, 3)).toEqual(['15,5 kN', '0,90', '10,3 kat']);

  // Boy 2 m: aynı yükte burkulur. Uçlar ok tuşuyla ankastre-ankastre yapılınca yine ayakta.
  await length(page).focus();
  await page.keyboard.press('End');
  await expect(length(page)).toHaveValue('2');
  await expect(page.locator('.alerts .alert--bad')).toContainText('Burkuldu.');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await page.getByRole('radio', { name: 'İki ucu mafsallı' }).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'İki ucu ankastre' })).toBeChecked();
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.alerts')).toHaveCount(0);

  // Boy 1 m'ye döner (kritik yük 62 kN); yük fareyle 30'un üstüne sürüklenir.
  await length(page).fill('1');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await load(page).scrollIntoViewIfNeeded();
  const box = (await load(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + (value / 80) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(14), y);
  await page.mouse.down();
  await page.mouse.move(at(40), y, { steps: 6 });
  await page.mouse.up();
  const reached = Number(await load(page).inputValue());
  expect(Math.abs(reached - 40)).toBeLessThanOrEqual(3);
  await expect(taskState(page, 0)).toHaveText('✓');
  const state: BucklingParams = { load: reached, length: 1, ends: 'fixed', section: 'round', material: 'strong' };
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(state, bucklingSim.solve({ ...state })));
});

test('kilitli kapıda kritik yük yok; gösteri sonu durağan karedir ve kolon yana açılmıştır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(EULER.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const drawn = async () => (await recordedFrame(page)).texts.map((text) => squash(text.text));
  await expect.poll(drawn).toEqual(['P = 2,0 kN', 'kesit', 'KL =', '1,00 m']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const pink = ([r, g, b, a]: readonly number[]) => a! > 200 && r! > 200 && g! < 150 && b! > 130;
  expect((await readPixels(page, 0, 0, size.width, size.height)).filter(pink)).toEqual([]);

  await predictOn(page, EULER);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(load(page)).toHaveValue('14');
  await expect.poll(drawn).toEqual(expect.arrayContaining(['P = 14,0 kN', 'kritik', '15,5 kN', 'ezilme', '157,1 kN']));
  // Kolonun ortası eksenden en az 35 px sağda, mavi.
  const l = computeLayout(size.width, size.height);
  const middle = await readPixels(page, Math.round(l.axis) + 35, Math.round(l.base - l.s / 2), 12, 1);
  expect(middle.some(([r, , b, a]) => a! > 200 && b! > 200 && r! < 150)).toBe(true);
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
