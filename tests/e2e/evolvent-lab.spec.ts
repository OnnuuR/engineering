import { expect, test, type Page } from './support/test';
import { LEGEND } from '@/components/sims/involute/renderer';
import { readoutRows, summaryText } from '@/components/sims/involute/text';
import { involuteSim, type InvoluteParams } from '@/lib/sim/involute.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openAdvanced, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { INVOLUTE } from './support/pages/evolvent-disli';
import { applyWideText } from './support/wide-text';

/**
 * Dişli görünümünün yalnızca tarayıcıda görülen yanları. Diş biçimi, noktaların hat üstünde kalması, okların yönü
 * ve kilit birim testlerindedir (`tests/unit/involute.test.ts`, `involute-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const END: InvoluteParams = { shift: 2, z1: 20, z2: 40, view: 'teeth', alpha: '20' };
const rowsOf = (state: InvoluteParams, locked = false) => readoutRows(involuteSim.solve({ ...state }), locked).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, INVOLUTE);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of [END, { ...END, shift: 0, z1: 27, z2: 45 }, { ...END, shift: 4, z1: 18, z2: 28 }]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      for (const [i, value] of [state.shift, state.z1, state.z2].entries()) await slider(page, INVOLUTE, i).fill(String(value));
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`${state.z1} diş, döndüren`, `${state.z2} diş`, `i = ${rows[0]}`, `α′ = ${rows[1]}`]));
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

test('dişliler döner ve durdurulur; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet her kontrolü izler', async ({ page }) => {
  test.setTimeout(60_000);
  await openGateAfterDemoOf(page, INVOLUTE);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  const first = await digest();
  await expect.poll(digest).not.toBe(first);
  await page.getByRole('button', { name: 'Dönmeyi durdur' }).click();
  await page.waitForTimeout(100);
  const frozen = await digest();
  await page.waitForTimeout(300);
  expect(await digest()).toBe(frozen);
  await expect(page.getByRole('button', { name: 'Döndür', exact: true })).toBeVisible();

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, INVOLUTE, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(2, 44);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(0, 1.6);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, INVOLUTE);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, INVOLUTE)).toHaveValue('0');
  const press = async (index: number, key: string, times: number) => {
    await slider(page, INVOLUTE, index).focus();
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  await press(0, 'ArrowRight', 7);
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await press(1, 'ArrowLeft', 1);
  await expect(taskState(page, 0)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: InvoluteParams) => expect(status).toHaveText(summaryText(involuteSim.solve({ ...state }), state.view, false));
  const now: InvoluteParams = { ...END, shift: 1.4, z1: 19 };
  await says(now);
  await slider(page, INVOLUTE, 2).fill('45');
  await says({ ...now, z2: 45 });
  await page.locator('.controls').getByRole('button', { name: 'İpi göster', exact: true }).click();
  await says({ ...now, z2: 45, view: 'rope' });
  await openAdvanced(page);
  await page.locator('.controls').getByRole('radio', { name: '25°', exact: true }).check({ force: true });
  await says({ ...now, z2: 45, view: 'rope', alpha: '25' });
});

test('kilitli kapıda hat, ok ve değer yok; kapıdan sonra gösteri sonu durağan karedir ve iki çift değer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(INVOLUTE.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  await expect.poll(() => drawn(page)).toEqual(['20 diş, döndüren', '40 diş', 'değme bölgesi']);
  const probe = async (name: string) =>
    (await page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name)).replace('#', '').match(/../g)!.map((hex) => Number.parseInt(hex, 16)) as [number, number, number];
  const colors = [await probe('--c-mark'), await probe('--c-dynamic')];
  const counts = async () => {
    const pixels = await readPixels(page, 0, 0, size.width, size.height);
    return colors.map((color) => pixels.filter((p) => p[3] > 200 && Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 30).length);
  };
  expect(await counts()).toEqual([0, 0]);
  expect(await tableOf(page)).toEqual(['—', '—', '—', '—', '120,0 mm']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Kavrama hattı ve değerler tahminden sonra görünür\.$/);

  await predictOn(page, INVOLUTE);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, INVOLUTE)).toHaveValue('2');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['i = 2,00', 'α′ = 22,4°', 'değen çift: 2']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  for (const count of await counts()) expect(count).toBeGreaterThan(80);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.teeth.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
