import { expect, test, type Page } from './support/test';
import { LEGEND, readoutRows, summaryText } from '@/components/sims/streakline/text';
import { streaklineSim, type StreaklineParams } from '@/lib/sim/streakline.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { AKIM } from './support/pages/akim-cizgisi';
import { applyWideText } from './support/wide-text';

/**
 * Üç çizgi görünümünün yalnızca tarayıcıda görülen yanları. Dumanın, topun yolunun ve akım çizgilerinin yeri ve yönü,
 * yazıların bütün ızgarada çakışmaması birim testlerindedir (`tests/unit/streakline-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const solve = (state: StreaklineParams) => streaklineSim.solve({ ...state });
const rowsOf = (state: StreaklineParams) => readoutRows(state, solve(state), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const END: StreaklineParams = { t: 20, turn: 90 };
/** Kapı kilitliyken de duran yazılar: soruda verilenler, pusula, baca ve ölçek */
const GIVEN = ['rüzgâr, hep 2 m/s', '0', '10', '20 s', 'K', '10 m', 'baca'];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; tablo modelinkidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, AKIM);
  // Gösteri sonu, üst üste üç çizgi, katlanan duman, iki görevin durumları, kısa duman, dönüş anı ve en uzun yön adı.
  const states: StreaklineParams[] = [END, { t: 20, turn: 0 }, { t: 20, turn: 180 }, { t: 16, turn: 135 }, { t: 15, turn: 0 }, { t: 3, turn: 90 }, { t: 10, turn: 45 }, { t: 18.4, turn: 30 }];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await slider(page, AKIM, 0).fill(String(state.t));
      await slider(page, AKIM, 1).fill(String(state.turn));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([...GIVEN, 'ilk top']));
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
      // Tablo da kendi kutusunda yana kaymaz: yönü sözle yazan değer satır kırar.
      if (!spacing) expect(await page.locator('.readout').evaluate((el) => el.scrollWidth - el.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev: gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet iki kaydırıcıyı da izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, AKIM);
  const [t, turn] = [slider(page, AKIM, 0), slider(page, AKIM, 1)];
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: typeof t, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (n: number) => box.x + 8 + ((n - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // Birincisi: köşe kuzeybatıda, 10-14 m uzakta. İkincisi: rüzgâr hiç dönmez, duman 30 m.
  await drag(turn, 135);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(t, 16);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(turn, 0);
  await expect(turn).toHaveAttribute('aria-valuetext', '0°, rüzgâr dönmez');
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, AKIM);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(t).toHaveValue('0');
  const status = page.locator('.view > [role="status"]');
  const says = async (state: StreaklineParams) => expect(status).toHaveText(summaryText(state, solve(state), false));
  await says({ t: 0, turn: 90 });
  await turn.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(turn).toHaveValue('135');
  await says({ t: 0, turn: 135 });
  await t.focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('PageUp');
  await expect(t).toHaveValue('16');
  await expect(taskState(page, 0)).toHaveText('✓');
  await says({ t: 16, turn: 135 });
  await turn.focus();
  await page.keyboard.press('Home');
  await expect(taskState(page, 1)).toHaveText('✓');
  await says({ t: 16, turn: 0 });
});

test('kilitli kapıda duman, topun yolu ve akım çizgileri yok; kapıdan sonra gösteri sonu durağan karedir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(AKIM.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  await expect.poll(() => drawn(page)).toEqual(GIVEN);
  const cssColor = (name: string) => page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name);
  const rgb = (hex: string) => hex.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)) as [number, number, number];
  const [pinkHex, orangeHex] = [await cssColor('--c-mark'), await cssColor('--c-dynamic')];
  /** Rüzgâr günlüğünün altındaki haritada pembe (topun yolu) ve turuncu (akım çizgileri) piksel sayısı */
  const counts = async () => {
    const { texts } = await recordedFrame(page);
    const top = texts.find(({ text }) => text === '10')!.bottom + 2;
    const map = await readPixels(page, 0, top, size.width, size.height - top);
    return [pinkHex, orangeHex].map((hex) => {
      const color = rgb(hex);
      return map.filter((p) => p[3] > 200 && Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 40).length;
    });
  };
  expect(await counts()).toEqual([0, 0]);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Duman ve çizgiler tahminden sonra görünür\.$/);

  await predictOn(page, AKIM);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, AKIM)).toHaveValue('20');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining([...GIVEN, 'ilk top', 'duman', 'topun yolu', 'akım çizgisi']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Duman bacadan 20,0\sm kuzeye, oradan 20,0\sm doğuya uzanıyor\./);
  const [pink, orange] = await counts();
  expect(pink).toBeGreaterThan(400);
  expect(orange).toBeGreaterThan(100);
  // Lejantın yazıları ve renk anahtarları tuvaldeki renklerdir.
  const key = page.locator('.legend[data-sim-key] li');
  expect((await key.allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const paint = (await key.locator('.swatch').evaluateAll((swatches) => swatches.map((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).backgroundImage]))) as [string, string][];
  const text = rgb(await cssColor('--text'));
  expect(paint[0]![0]).toBe(`rgb(${text.join(', ')})`);
  expect(paint[1]![0]).toMatch(/0\.5\)$/);
  expect(paint[2]![0]).toBe(`rgb(${rgb(pinkHex).join(', ')})`);
  expect(paint[3]![1]).toContain(`rgb(${rgb(orangeHex).join(', ')})`);
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
