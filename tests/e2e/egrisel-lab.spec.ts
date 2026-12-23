import { expect, test, type Page } from './support/test';
import { LEGEND } from '@/components/sims/curvilinear/renderer';
import { bandLines, gaugeValue, readoutRows, summaryText } from '@/components/sims/curvilinear/text';
import { curvilinearSim, type CurvilinearParams } from '@/lib/sim/curvilinear.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { EGRISEL, splitBy } from './support/pages/egrisel-hareket';
import { applyWideText } from './support/wide-text';

/**
 * Eğrisel hareket görünümünün yalnızca tarayıcıda görülen yanları. Okun, gölgelerin ve göstergelerin boyu ve yönü,
 * yazıların bütün ızgarada çakışmaması birim testlerindedir (`tests/unit/curvilinear-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const solve = (state: CurvilinearParams) => curvilinearSim.solve({ ...state });
const rowsOf = (state: CurvilinearParams) => readoutRows(solve(state), false).map((row) => squash(row.value));
const END: CurvilinearParams = { s: 40, v: 15, at: 0, axes: 'polar' };
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const axesName = (state: CurvilinearParams) => (state.axes === 'nt' ? 'Yola göre: n\u2011t' : 'Radara göre: r\u2011θ');

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, EGRISEL);
  // Gösteri sonu, yolun başında fren, virajda fren, virajın sonunda en hızlı gaz, merkeze en çok yaklaşan normal gölge.
  const states: CurvilinearParams[] = [
    END,
    { s: 0, v: 16, at: -4, axes: 'polar' },
    { s: 110, v: 12, at: -4, axes: 'nt' },
    { s: 142, v: 16, at: 4, axes: 'polar' },
    { s: 120, v: 16, at: 0.5, axes: 'nt' },
  ];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await splitBy(page, axesName(state));
      await slider(page, EGRISEL, 0).fill(String(state.s));
      await slider(page, EGRISEL, 1).fill(String(state.v));
      await slider(page, EGRISEL, 2).fill(String(state.at));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      await canvas(page).scrollIntoViewIfNeeded();
      const lines = [...bandLines(solve(state), state.axes).map(({ text }) => text), ...['at', 'rDotDot', 'total'].map((id) => gaugeValue(solve(state), id))].map(squash);
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(lines));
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

test('iki görev: gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet her kontrolü ve eksen düğmelerini izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, EGRISEL);
  const [s, v, at] = [0, 1, 2].map((index) => slider(page, EGRISEL, index)) as [ReturnType<typeof slider>, ReturnType<typeof slider>, ReturnType<typeof slider>];
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: typeof s, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (n: number) => box.x + 8 + ((n - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // İkinci görev: viraja gir, gaz ver. Birincisi: frene bas ve yavaşla.
  await drag(s, 98);
  await drag(at, 2.5);
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(at, -3);
  await expect(at).toHaveAttribute('aria-valuetext', /^3,0\sm\/s², araba yavaşlıyor$/);
  await drag(v, 8);
  await expect(taskState(page, 0)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, EGRISEL);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(s).toHaveValue('0');
  await at.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
  await expect(at).toHaveValue('-3');
  await v.focus();
  await page.keyboard.press('Home');
  await s.focus();
  await page.keyboard.press('End');
  await expect(taskState(page, 0)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: CurvilinearParams) => expect(status).toHaveText(summaryText(state, solve(state), false));
  await says({ s: 142, v: 6, at: -3, axes: 'polar' });
  // Eksen düğmeleri radyodur: ok tuşu seçimi değiştirir. Hiçbir okuma değişmez, yalnızca okun bölünüşü.
  const before = await tableOf(page);
  await page.locator('.view .axes').getByRole('radio', { name: 'Radara göre: r\u2011θ' }).focus();
  await page.keyboard.press('ArrowLeft');
  await says({ s: 142, v: 6, at: -3, axes: 'nt' });
  expect(await tableOf(page)).toEqual(before);
  await v.fill('15');
  await says({ s: 142, v: 15, at: -3, axes: 'nt' });
  await at.fill('3');
  await s.fill('100');
  await expect(taskState(page, 1)).toHaveText('✓');
  await says({ s: 100, v: 15, at: 3, axes: 'nt' });
});

test('kilitli kapıda ok, eksen, çubuk ve değer yok; kapıdan sonra gösteri sonu durağan karedir: ok yok, radarın çubuğu dolu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(EGRISEL.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const names = ['sürat göstergesi: v̇', 'radar: r̈', 'arabanın ivmesi: a'];
  await expect.poll(() => drawn(page)).toEqual([...names, '−5', '0', '5', '10', 'radar']);
  const hex = async (name: string) =>
    (await page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name)).replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)) as [number, number, number];
  const [green, blue] = [await hex('--c-elevation'), await hex('--c-static')];
  /** Göstergelerin üstündeki yeşil (radarın çubuğu) ve bütün tuvaldeki mavi (normal gölge) piksel sayısı */
  const counts = async () => {
    // Çubuk, üçüncü göstergenin adıyla ikincisininki arasındaki şerittedir.
    const { texts } = await recordedFrame(page);
    const [top, bottom] = [texts.find(({ text }) => text === names[1])!.bottom, texts.find(({ text }) => text === names[2])!.top];
    const like = (pixels: Awaited<ReturnType<typeof readPixels>>, color: readonly [number, number, number]) =>
      pixels.filter((p) => p[3] > 200 && Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 40).length;
    const strip = await readPixels(page, 0, top, size.width * 0.66, bottom - top);
    return [like(strip, green), like(await readPixels(page, 0, 0, size.width, size.height), blue)];
  };
  expect(await counts()).toEqual([0, 0]);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Göstergeler ve ivme oku tahminden sonra görünür\.$/);
  for (const radio of await page.locator('.view .axes input').all()) await expect(radio).toBeDisabled();

  await predictOn(page, EGRISEL);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, EGRISEL)).toHaveValue('40');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['a = 0', '11,25 m/s²', 'radyal = 0,00 m/s²', 'enine = 0,00 m/s²', 'r = 20,0 m']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Arabanın üstünde ivme oku yok\./);
  const [bar, shadow] = await counts();
  expect(bar).toBeGreaterThan(300);
  expect(shadow).toBe(0);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
