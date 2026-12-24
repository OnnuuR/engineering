import { expect, test, type Page } from './support/test';
import { circleGeometry, computeLayout } from '@/components/sims/merchant/geometry';
import { NAMES, crosses, onRim } from '@/components/sims/merchant/labels';
import { LEGEND } from '@/components/sims/merchant/renderer';
import { readoutRows, sceneState, summaryText } from '@/components/sims/merchant/text';
import { merchantSim, type MerchantParams } from '@/lib/sim/merchant.sim';
import { symbolText } from '@/lib/symbols';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openAdvanced, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { MERCHANT } from './support/pages/merchant-dairesi';
import { applyWideText } from './support/wide-text';

/**
 * Merchant görünümünün yalnızca tarayıcıda görülen yanları. Köşelerin çemberde kalması, okların yönü ve talaşın
 * kalınlığı bütün durumlarda birim testlerindedir (`tests/unit/merchant.test.ts`, `merchant-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const OPEN: MerchantParams = { rake: 0, mu: 0.8, depth: 0.5, tau: '400' };
const END: MerchantParams = { ...OPEN, rake: 15 };
const rowsOf = (state: MerchantParams) => readoutRows(merchantSim.solve({ ...state }), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const circleOf = ({ width, height }: { width: number; height: number }, state: MerchantParams) =>
  circleGeometry(computeLayout(width, height), sceneState(state, merchantSim.solve({ ...state }), false));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, taşmaz, dairedeki oklara ve en büyük daireye binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, MERCHANT);
  const names = new Set(Object.values(NAMES).map(([text]) => text));
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    // Gösteri sonu, en büyük daire, iki ince tabaka
    for (const state of [END, { ...OPEN, rake: -5, mu: 0.9 }, { ...OPEN, rake: 20, mu: 0.4, depth: 0.2 }, { ...OPEN, rake: 10, depth: 0.3 }]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      for (const [i, value] of [state.rake, state.mu, state.depth].entries()) await slider(page, MERCHANT, i).fill(String(value));
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`F_c = ${rows[0]}`, `R = ${rows[6]}`, `φ = ${rows[7]}`, `t_c = ${rows[8]}`]));
      const { texts } = await recordedFrame(page);
      const size = await sizeOf(page);
      const l = computeLayout(size.width, size.height);
      const g = circleOf(size, state);
      const found: string[] = [];
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) {
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) found.push(`"${a.text}" ile "${b.text}"`);
        }
        if (/^(?:F_c|R) = /.test(a.text) && onRim(a, l.center, g.r)) found.push(`"${a.text}" dairenin çizgisinde`);
        const over = names.has(a.text) ? g.arrows.filter(({ from, to }) => crosses(a, from, to)) : [];
        for (const { id } of over) found.push(`"${a.text}" ${id} okunun üstünde`);
        if (a.left < -0.5 || a.right > size.width + 0.5 || a.top < -0.5 || a.bottom > size.height + 0.5) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: biri fareyle, biri klavyeyle; tablo ve ekran okuyucu özeti her kontrolü izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, MERCHANT);
  const [rake, mu, depth] = [slider(page, MERCHANT, 0), slider(page, MERCHANT, 1), slider(page, MERCHANT, 2)];
  await expect(rake).toHaveValue('15');
  expect(await tableOf(page)).toEqual(rowsOf(END));

  // Fareyle: takım yüzü daha da geriye yatar, kuvvet 1770 N'un altına iner.
  await rake.scrollIntoViewIfNeeded();
  const box = (await rake.boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value + 5) / 25) * (box.width - 16);
  await page.mouse.move(at(15), box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(at(19), box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  expect(Number(await rake.inputValue())).toBeGreaterThanOrEqual(17);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Klavyeyle: uç kalınlaşır (−5°, sonra 5°), sürtünme azalır.
  await rake.focus();
  await page.keyboard.press('Home');
  await expect(rake).toHaveAttribute('aria-valuetext', 'eksi 5°');
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  await expect(rake).toHaveValue('5');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await mu.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await expect(mu).toHaveValue('0.6');
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: MerchantParams) => {
    await expect(status).toHaveText(summaryText(merchantSim.solve({ ...state })));
    expect(await tableOf(page)).toEqual(rowsOf(state));
  };
  const now: MerchantParams = { ...OPEN, rake: 5, mu: 0.6 };
  await says(now);
  await depth.focus();
  await page.keyboard.press('ArrowLeft');
  await says({ ...now, depth: 0.45 });
  await openAdvanced(page);
  await page.locator('.controls').getByRole('radio', { name: /^300\sMPa$/ }).check({ force: true });
  await says({ ...now, depth: 0.45, tau: '300' });
});

test('kilitli kapıda kuvvet, daire ve değer yok; kapıdan sonra gösteri sonu durağan karedir, daire küçülmüş, takım yüzü 15° yatmıştır; "Sıfırla" yüzü dikleştirir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(MERCHANT.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['takım', 'iş parçası', 't₀', 'talaş', 'Kuvvetler tahminden', 'sonra çizilir']);
  const size = await sizeOf(page);
  const probe = async (name: string) =>
    (await page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name)).replace('#', '').match(/../g)!.map((hex) => Number.parseInt(hex, 16)) as [number, number, number];
  const colors = [await probe('--c-static'), await probe('--c-elevation')];
  const counts = async () => {
    const pixels = await readPixels(page, 0, 0, size.width, size.height);
    return colors.map((color) => pixels.filter((p) => p[3] > 200 && Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 30).length);
  };
  expect(await counts()).toEqual([0, 0]);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Kuvvetler ve Merchant dairesi tahminden sonra çizilir\.$/);

  await predictOn(page, MERCHANT);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, MERCHANT)).toHaveValue('15');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['φ = 33,2°', 'F_c = 1836 N', 'R = 2004 N', 'F_s', 'F_n', 'F', 'N', 'F_t']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  for (const count of await counts()) expect(count).toBeGreaterThan(80);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => symbolText(squash(text))));
  // Daire gerçekten model boyunda çizilmiştir: alt noktasında çizgi var, açılış dairesinin alt noktası boş.
  const l = computeLayout(size.width, size.height);
  const [now, before] = [circleOf(size, END).r, circleOf(size, OPEN).r];
  const bright = async (y: number) => (await readPixels(page, Math.round(l.center[0]) - 1, Math.round(y) - 2, 3, 4)).some((p) => p[0] > 120 && p[1] > 120 && p[2] > 120);
  expect([await bright(l.center[1] + now), await bright(l.center[1] + before)]).toEqual([true, false]);
  expect(2 * (before - now)).toBeGreaterThan(60);
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);

  // Takım yüzünün yatıklığı [°] tuvalden: kesici kenarın 1,4 mm üstündeki satırda takımın dolgusu nerede başlıyor?
  const steel = await probe('--surface');
  const lean = async () => {
    const up = Math.round(1.4 * l.mm);
    const row = await readPixels(page, 0, Math.round(l.tip[1]) - up, size.width, 1);
    const face = row.findIndex((p) => p[3] === 255 && steel.every((channel, i) => p[i] === channel));
    return (Math.atan2(face - l.tip[0], up) * 180) / Math.PI;
  };
  expect(Math.abs((await lean()) - 15)).toBeLessThan(2);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, MERCHANT)).toHaveValue('0');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['φ = 25,7°', 'F_c = 2497 N', 'R = 3197 N']));
  expect(Math.abs(await lean())).toBeLessThan(2);
});
