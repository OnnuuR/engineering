import { expect, test, type Page } from './support/test';
import { circleGeometry, computeLayout } from '@/components/sims/mohr/geometry';
import { onRim } from '@/components/sims/mohr/labels';
import { readoutRows, sceneTexts, summaryText } from '@/components/sims/mohr/text';
import { mohrSim, type MohrParams } from '@/lib/sim/mohr.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { openAdvanced, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { MOHR } from './support/pages/mohr-dairesi';
import { applyWideText } from './support/wide-text';

/**
 * Mohr görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri bütün yüklerde
 * birim testlerindedir (`tests/unit/mohr-view.test.ts`).
 */
const theta = (page: Page) => slider(page, MOHR, 0);
const sigmaX = (page: Page) => slider(page, MOHR, 1);
const shear = (page: Page) => slider(page, MOHR, 2);
const sigmaY = (page: Page) => page.getByRole('slider', { name: /y yüzünde normal gerilme/ });
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));

type Rect = Pick<Frame['texts'][number], 'left' | 'right' | 'top' | 'bottom'>;
const overlap = (a: Rect, b: Rect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

/** Açılış, gösteri sonu, en büyük daire, iki uç (daire tuvalin kenarında), nokta daire. */
const STATES: ReadonlyArray<MohrParams> = [
  { theta: 0, sx: 100, sy: 0, txy: 0 },
  { theta: 45, sx: 100, sy: 0, txy: 0 },
  { theta: 130, sx: -100, sy: 100, txy: -50 },
  { theta: 22, sx: 100, sy: 100, txy: 50 },
  { theta: 170, sx: -100, sy: -100, txy: 50 },
  { theta: 30, sx: 60, sy: 60, txy: 0 },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, daireye binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, MOHR);
  await openAdvanced(page);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await sigmaX(page).fill(String(state.sx));
      await shear(page).fill(String(state.txy));
      await sigmaY(page).fill(String(state.sy));
      await theta(page).fill(String(state.theta));
      const q = mohrSim.solve({ ...state });
      const rows = readoutRows(q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const angle = squash(sceneTexts(q).theta);
      await expect.poll(async () => (await recordedFrame(page)).texts.map((text) => squash(text.text)), { message: where }).toContain(angle);
      const frame = await recordedFrame(page);
      const drawn = frame.texts.map((text) => squash(text.text));
      // Tuvaldeki iki gerilme tablonun ilk iki satırıdır.
      expect(drawn, where).toEqual(expect.arrayContaining([rows[0], rows[1], `2θ = ${2 * state.theta}°`]));
      const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
      const g = circleGeometry(computeLayout(size.width, size.height), state, state.theta);
      const found: string[] = [];
      frame.texts.forEach((a, i) => {
        for (const b of frame.texts.slice(i + 1)) if (overlap(a, b)) found.push(`"${a.text}" ile "${b.text}"`);
        if (g.r > 1 && onRim(a, g.center, g.r, -0.5)) found.push(`"${a.text}" dairenin çizgisinde`);
        if (a.left < -0.5 || a.right > size.width + 0.5 || a.top < -0.5 || a.bottom > size.height + 0.5) found.push(`"${a.text}" tuvalden taşıyor`);
        if (a.squeezed) found.push(`"${a.text}" sıkıştırılmış`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: açı fareyle ve klavyeyle; tablo ve ekran okuyucu özeti her kontrolü izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, MOHR);
  await expect(theta(page)).toHaveValue('45');
  await expect.poll(async () => (await tableOf(page)).slice(0, 2)).toEqual(['50 MPa', '−50 MPa']);

  // Kayma klavyeyle 0 → 50; θ_p = 22,5°. Açı fareyle oraya sürüklenir, son adımlar ok tuşlarıyla.
  await shear(page).focus();
  await page.keyboard.press('End');
  await expect(shear(page)).toHaveValue('50');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await theta(page).scrollIntoViewIfNeeded();
  const box = (await theta(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + (value / 180) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(45), y);
  await page.mouse.down();
  await page.mouse.move(at(23), y, { steps: 6 });
  await page.mouse.up();
  const reached = Number(await theta(page).inputValue());
  expect(Math.abs(reached - 23)).toBeLessThanOrEqual(4);
  await theta(page).focus();
  for (let i = reached; i !== 22; i += Math.sign(22 - i)) await page.keyboard.press(i > 22 ? 'ArrowLeft' : 'ArrowRight');
  await expect(theta(page)).toHaveValue('22');
  await expect(taskState(page, 0)).toHaveText('✓');

  // 45° ötesi: kayma yarıçap kadar, normal gerilme merkezde.
  for (let i = 0; i < 45; i++) await page.keyboard.press('ArrowRight');
  await expect(theta(page)).toHaveValue('67');
  await expect(taskState(page, 1)).toHaveText('✓');
  const status = page.locator('.view > [role="status"]');
  const state: MohrParams = { theta: 67, sx: 100, sy: 0, txy: 50 };
  await expect(status).toHaveText(summaryText(mohrSim.solve({ ...state })));
  await sigmaX(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(status).toHaveText(summaryText(mohrSim.solve({ ...state, sx: 80 })));
  await expect(sigmaX(page)).toHaveAttribute('aria-valuetext', /^80\sMPa çekme$/);
});

test('kilitli kapıda daire ve değer yok; gösteri sonu durağan karedir ve nokta dairenin tepesindedir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(MOHR.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const drawn = async () => (await recordedFrame(page)).texts.map((text) => squash(text.text));
  await expect.poll(drawn).toContain('100 MPa');
  expect((await drawn()).filter((text) => /MPa$|°$|′$|₁|₂/u.test(text))).toEqual(['100 MPa']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const l = computeLayout(size.width, size.height);
  const pink = ([r, g, b, a]: readonly number[]) => a! > 200 && r! > 200 && g! < 150 && b! > 130;
  expect((await readPixels(page, 0, 0, size.width, size.height)).filter(pink)).toEqual([]);

  await predictOn(page, MOHR);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(theta(page)).toHaveValue('45');
  await expect.poll(drawn).toEqual(expect.arrayContaining(['θ = 45°', '2θ = 90°', '50 MPa', '−50 MPa', 'X′', 'Y′', 'σ₁', 'σ₂']));
  // Nokta çizimde gerçekten tepede: pembe, merkezin tam üstünde yarıçap kadar yukarıda.
  const [cx, cy] = [l.ox + 50 * l.s, l.oy];
  expect((await readPixels(page, Math.round(cx) - 1, Math.round(cy - 50 * l.s) - 1, 3, 3)).some(pink)).toBe(true);
  expect(2 * 50 * l.s).toBeGreaterThan(70);
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
