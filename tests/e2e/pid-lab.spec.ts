import { expect, test, type Page } from './support/test';
import { computeLayout, tempY } from '@/components/sims/pid/geometry';
import { LEGEND } from '@/components/sims/pid/renderer';
import { readoutRows } from '@/components/sims/pid/text';
import type { Gains } from '@/lib/physics/pid';
import { pidSim } from '@/lib/sim/pid.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { PID } from './support/pages/pid-kontrol';
import { applyWideText } from './support/wide-text';

/**
 * PID görünümünün yalnızca tarayıcıda görülen yanları. Yerleşim, ölçek, çubukların yönü ve kilit birim
 * testlerindedir (`tests/unit/pid-view.test.ts`); burada gerçek yazı tipi, iki görev (fare ve klavye) ve
 * kilitli kapı ile durağan gösteri sonu sınanır.
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const expected = (gains: Gains, locked = false) => readoutRows(pidSim.solve({ ...gains }), locked).map((row) => squash(row.value));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = (frame: Frame) => frame.texts.map(({ text }) => squash(text));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodadır', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, PID);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of [{ kp: 4, ki: 0, kd: 0 }, { kp: 10, ki: 1.5, kd: 12 }, { kp: 1, ki: 4, kd: 0 }]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      for (const [i, value] of [state.kp, state.ki, state.kd].entries()) await slider(page, PID, i).fill(String(value));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(expected(state));
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(async () => drawn(await recordedFrame(page)), { message: where }).toContain('t = 40 dk');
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

test('oynatma sürer ve duraklatılır; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır', async ({ page }) => {
  test.setTimeout(60_000);
  await openGateAfterDemoOf(page, PID);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  const first = await digest();
  // Döngü önce son anda bekler, sonra baştan oynar.
  await expect.poll(digest, { timeout: 15_000 }).not.toBe(first);
  await page.getByRole('button', { name: 'Oynatmayı durdur' }).click();
  await page.waitForTimeout(100);
  const frozen = await digest();
  await page.waitForTimeout(300);
  expect(await digest()).toBe(frozen);
  await page.getByRole('button', { name: 'Oynat', exact: true }).click();

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, PID, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(1, 0.6);
  await expect(taskState(page, 0)).toHaveText('✓');
  await drag(0, 9);
  await drag(1, 1.2);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(2, 10);
  await expect(taskState(page, 1)).toHaveText('✓');
  // Özet durulunca okunur ve üç kazancı da söyler.
  await expect(page.locator('.view > [role="status"]')).toHaveText(/^Kp 9, Ki 1,\d\sdk⁻¹, Kd (?:9|10|11)\sdk: kalıcı hata 0,0\s°C, aşım %\d+, oturma süresi \d+\sdk\.$/);

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, PID);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, PID)).toHaveValue('1');
  const press = async (index: number, times: number) => {
    await slider(page, PID, index).focus();
    for (let i = 0; i < times; i++) await page.keyboard.press('ArrowRight');
  };
  await press(0, 7);
  await expect(slider(page, PID)).toHaveValue('8');
  await press(1, 5);
  await expect(taskState(page, 0)).toHaveText('✓');
  await press(1, 5);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await press(2, 8);
  await expect(taskState(page, 1)).toHaveText('✓');
});

test('kilitli kapıda eğri, çubuk ve değer yok; kapıdan sonra gösteri sonu durağan karedir ve sıcaklık hedefin altındadır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(PID.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  await expect.poll(async () => (await recordedFrame(page)).texts.length).toBeGreaterThan(0);
  const colorOf = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const blue = await colorOf('p');
  const l = computeLayout(size.width, size.height);
  // P'nin rengi grafiğin ve çubuğun içinde; altındaki "P" harfi bu bölgede değildir.
  const count = async () => {
    const pixels = await readPixels(page, 0, l.parts.y, size.width, l.parts.h);
    return pixels.filter((p) => p[3] > 200 && Math.hypot(p[0] - blue[0], p[1] - blue[1], p[2] - blue[2]) < 30).length;
  };
  expect(await count()).toBe(0);
  expect(drawn(await recordedFrame(page)).filter((text) => text.includes('='))).toEqual([]);
  expect(await tableOf(page)).toEqual(expected({ kp: 1, ki: 0, kd: 0 }, true));
  expect((await tableOf(page)).slice(0, 4)).toEqual(['—', '—', '—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Eğriler ve okumalar tahminden sonra görünür\.$/);

  await predictOn(page, PID);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, PID)).toHaveValue('4');
  await expect.poll(async () => drawn(await recordedFrame(page))).toContain('t = 40 dk');
  expect(await tableOf(page)).toEqual(expected({ kp: 4, ki: 0, kd: 0 }));
  await expect.poll(count).toBeGreaterThan(300);
  await expect(canvas(page)).toHaveAttribute('aria-label', /sonunda hedefin 20,0\s°C altında durur/);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // Ana etki: açılıştaki kalıcı hata (50 °C) 390 px telefonda en az 60 px, gösteri sonundaki en az 24 px.
  expect(tempY(l, 70) - tempY(l, 120)).toBeGreaterThanOrEqual(60);
  expect(tempY(l, 100) - tempY(l, 120)).toBeGreaterThanOrEqual(24);
});
