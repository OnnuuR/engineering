import { expect, test, type Page } from './support/test';
import { LEGEND } from '@/components/sims/thermalwall/renderer';
import { layerRows, readoutRows } from '@/components/sims/thermalwall/text';
import { thermalwallSim, type WallParams } from '@/lib/sim/thermalwall.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { ISIL } from './support/pages/isil-direnc-devreleri';
import { applyWideText } from './support/wide-text';

/**
 * Isıl direnç görünümünün yalnızca tarayıcıda görülen yanları. Yazıların bütün ızgarada çizgiye, oka ve zincire
 * binmemesi, ölçek ve eğimler birim testlerindedir (`tests/unit/thermalwall-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const expected = (state: WallParams, locked = false) => {
  const q = thermalwallSim.solve({ ...state });
  return [...readoutRows(q, locked).map((row) => row.value), ...layerRows(q, locked).flatMap((row) => [row.resistance, row.drop])].map(squash);
};
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = (frame: Frame) => frame.texts.map(({ text }) => squash(text));
const START: WallParams = { brick: 20, ins: 0, tout: -5, hout: 25 };

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, ISIL);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of [{ ...START, brick: 40 }, { ...START, brick: 10, tout: -15 }, { ...START, brick: 40, ins: 5, tout: 10 }, { ...START, ins: 5 }]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await slider(page, ISIL, 0).fill(String(state.brick));
      await slider(page, ISIL, 1).fill(String(state.ins));
      await slider(page, ISIL, 2).fill(String(state.tout));
      const cells = expected(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(cells);
      await canvas(page).scrollIntoViewIfNeeded();
      const total = cells.at(-2)!;
      await expect.poll(async () => drawn(await recordedFrame(page)), { message: where }).toEqual(expect.arrayContaining([`q = ${cells[0]}`, cells[1], `ΣR = ${total}`]));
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

test('iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet durulunca okunur', async ({ page }) => {
  test.setTimeout(60_000);
  await openGateAfterDemoOf(page, ISIL);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, ISIL, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(1, 4.5);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(2, -15);
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toHaveText(/^Tuğla 40\scm, yalıtım \d,\d\scm, dışarısı −15\s°C, .*ısı akısı \d+,\d\sW\/m², iç yüzey 1[78],\d\s°C; sıcaklık en çok yalıtımda düşüyor\.$/);

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, ISIL);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, ISIL)).toHaveValue('20');
  await slider(page, ISIL, 1).focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
  await expect(slider(page, ISIL, 1)).toHaveValue('4');
  await expect(taskState(page, 0)).toHaveText('✓');
  await slider(page, ISIL, 2).focus();
  await page.keyboard.press('Home');
  await expect(taskState(page, 1)).toHaveText('✓');
});

test('kilitli kapıda sıcaklık çizgisi, ok, zincir ve değer yok; kapıdan sonra gösteri sonu durağan karedir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(ISIL.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  await expect.poll(async () => (await recordedFrame(page)).texts.length).toBeGreaterThan(0);
  const colorOf = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const colors = [await colorOf('heat'), await colorOf('film')];
  // Bütün tuvali taşımak pahalıdır: her durumda bir kez okunur, iki renk aynı okumadan sayılır.
  const counts = async () => {
    const pixels = await readPixels(page, 0, 0, size.width, size.height);
    return colors.map((color) => pixels.filter((p) => p[3] > 200 && Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 30).length) as [number, number];
  };
  expect(await counts(), 'akı oku ve film parçaları çizilmez').toEqual([0, 0]);
  expect(drawn(await recordedFrame(page)).filter((text) => text.includes('='))).toEqual([]);
  expect(await tableOf(page)).toEqual(expected(START, true));
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Okumalar tahminden sonra görünür\.$/);

  await predictOn(page, ISIL);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, ISIL)).toHaveValue('40');
  await expect.poll(async () => drawn(await recordedFrame(page))).toEqual(expect.arrayContaining(['q = 33,9 W/m²', 'ΣR = 0,736', '15,8 °C']));
  expect(await tableOf(page)).toEqual(expected({ ...START, brick: 40 }));
  const open = await counts();
  expect(open[0]).toBeGreaterThan(1000);
  expect(open[1]).toBeGreaterThan(300);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
