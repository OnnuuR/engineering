import { expect, test, type Page } from './support/test';
import { computeLayout, tempY, timeX } from '@/components/sims/ttt/geometry';
import { LEGEND } from '@/components/sims/ttt/renderer';
import { readoutRows, stageLabel, summaryText } from '@/components/sims/ttt/text';
import { tttSim, type TttParams } from '@/lib/sim/ttt.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { TTT, chooseHold, waterToggle } from './support/pages/ttt-diyagrami-ve-martenzit';
import { applyWideText } from './support/wide-text';

/**
 * TTT görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri (1128 durumda yolun yeri,
 * bandın şeritleri, tanelerin alan oranları, yazıların yola ve eğrilere binmemesi) birim testlerindedir
 * (`tests/unit/ttt-view.test.ts`).
 */
const bath = (page: Page) => slider(page, TTT);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const solve = (p: TttParams) => tttSim.solve({ ...p });
const rowsOf = (p: TttParams) => readoutRows(p, solve(p), false).map((row) => squash(row.value));

async function reach(page: Page, p: TttParams): Promise<void> {
  await bath(page).fill(String(p.temp));
  await chooseHold(page, p.hold);
  await waterToggle(page).setChecked(p.quench);
}

/** Gösteri sonu; üç yapı birden; suya kısa iniş; M_s'nin altında uzun bekleme; doğrudan su; en sağdaki iniş; burunda. */
const STATES: ReadonlyArray<TttParams> = [
  { temp: 600, hold: '10', quench: false },
  { temp: 630, hold: '10', quench: true },
  { temp: 250, hold: '100', quench: true },
  { temp: 150, hold: '1000', quench: false },
  { temp: 20, hold: '1', quench: true },
  { temp: 480, hold: '1000', quench: true },
  { temp: 550, hold: '1', quench: true },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; paylar tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, TTT);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await reach(page, state);
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const names = ['perlit', 'beynit', 'martenzit', 'kalan östenit'];
      const parts = names.map((name, i) => `${name} ${rows[i + 1]}`).filter((text) => !text.endsWith(' %0,0'));
      await expect.poll(async () => (await drawn(page)).filter((text) => text.includes('%')), { message: where }).toEqual(parts);
      const { texts, width } = await recordedFrame(page);
      // Olağan aralıkta bütün adlar yazılır; geniş aralıkta sığmayan ad hiç yazılmaz, yarım kalmaz.
      if (!spacing) expect(texts.map(({ text }) => text), where).toEqual(expect.arrayContaining(['burun', 'perlit', 'beynit', expect.stringMatching(/^M_s/)]));
      const found: string[] = [];
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1))
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) found.push(`"${a.text}" ile "${b.text}"`);
        if (a.left < -0.5 || a.right > width + 0.5) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: biri klavyeyle, öbürü fareyle; özet izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, TTT);
  await expect(bath(page)).toHaveValue('600');
  await expect.poll(() => tableOf(page)).toEqual(['1,4 s sonra, perlit', '%97,7', '%0,0', '%0,0', '%2,3', '600 °C']);

  // Klavye: su açılır, banyo dönüşümün yarım kaldığı sıcaklığa çıkar.
  await waterToggle(page).focus();
  await page.keyboard.press('Space');
  await expect.poll(async () => (await tableOf(page))[5]).toBe('20 °C');
  await bath(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(bath(page)).toHaveValue('615');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await page.keyboard.press('ArrowRight');
  await expect(bath(page)).toHaveValue('620');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Fare: süre 100 s, banyo M_s'nin üstünde, eğrinin solunda.
  await page.locator('.controls .segment', { hasText: /\b100\s/ }).click();
  await expect.poll(async () => (await tableOf(page))[1]).toBe('%100,0');
  await bath(page).scrollIntoViewIfNeeded();
  const box = (await bath(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value - 20) / 700) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(620), y);
  await page.mouse.down();
  await page.mouse.move(at(265), y, { steps: 8 });
  await page.mouse.up();
  await expect(taskState(page, 1)).toHaveText('✓');
  const end: TttParams = { temp: Number(await bath(page).inputValue()), hold: '100', quench: true };
  expect(end.temp).toBeGreaterThan(220);
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(solve(end), true, false));
});

test('kilitli kapıda eğri, yol, yapı ve değer yok; açılınca gösteri sonu durağan karedir: yol yüze girince renk değiştirir, soğuk banyoda M_s\'nin altı pembedir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(TTT.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['°C', '727', '600', '500', '400', '300', '200', '100', '0', '0,1', '1', '10', '100', '1000', 'süre (s), logaritmik', '10⁴', 'mikroyapı (şema)']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  /** Modelin verdiği tek noktanın rengi: süre [s], sıcaklık [°C], dikey kayma [px] */
  const pixel = async (time: number, temp: number, dx = 0, dy = 0) => (await readPixels(page, timeX(l, time) + dx, tempY(l, temp) + dy, 0.5, 0.5))[0]!.slice(0, 3);
  const swatch = async (name: string) => (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number);
  const [austenite, product, cold] = [await swatch('austenite'), await swatch('start'), await swatch('martensite')];
  const like = (a: number[], b: number[]) => Math.hypot(...a.map((value, i) => value - b[i]!)) < 40;
  const dark = (a: number[]) => Math.max(...a) < 60;
  expect([dark(await pixel(1, 550)), dark(await pixel(0.3, 600)), dark(await pixel(30, 500)), dark(await pixel(100, 220))]).toEqual([true, true, true, true]);

  await predictOn(page, TTT);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(bath(page)).toHaveValue('600');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['perlit %97,7', 'kalan östenit %2,3', 'burun']));
  const shown: TttParams = { temp: 600, hold: '10', quench: false };
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(shown, solve(shown), false));
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => text));
  // Burun başlama eğrisinin rengindedir; bant yüzden önce östenit, içinde altta perlit, üstte östenit rengidir.
  expect([like(await pixel(1, 550), product), like(await pixel(0.3, 600), austenite), like(await pixel(6, 600, 0, 3), product), like(await pixel(6, 600, 0, -4), austenite)]).toEqual([true, true, true, true]);
  // Eğrinin sağı dolu, solu boştur.
  const [face, free] = [await pixel(30, 500), await pixel(0.3, 480)];
  expect(face[2]! - free[2]!).toBeGreaterThan(30);
  const still = await digestPixels(page, 0, 0, width, height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, width, height)).toBe(still);

  await page.locator('.controls').getByRole('button', { name: 'Doğrudan suya at', exact: true }).click();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['martenzit %88,9', 'kalan östenit %11,1']));
  expect([like(await pixel(0.1, 60, -2), cold), like(await pixel(0.4, 20), cold), like(await pixel(1, 220), cold)]).toEqual([true, true, true]);
});
