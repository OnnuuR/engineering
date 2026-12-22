import { expect, test, type Page } from './support/test';
import { LEGEND } from '@/components/sims/coriolis/renderer';
import { bandLines, readoutRows, summaryText } from '@/components/sims/coriolis/text';
import { coriolisSim, type CoriolisParams } from '@/lib/sim/coriolis.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openAdvanced, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { CORIOLIS, pickOption } from './support/pages/coriolis-ivmesi';
import { applyWideText } from './support/wide-text';

/**
 * Coriolis görünümünün yalnızca tarayıcıda görülen yanları. Okların boyu ve yönü, izler ve yazıların bütün
 * ızgarada çakışmaması birim testlerindedir (`tests/unit/coriolis-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const rowsOf = (state: CoriolisParams, locked = false) => readoutRows(coriolisSim.solve({ ...state }), locked).map((row) => squash(row.value));
const END: CoriolisParams = { r: 0.8, v: 0.5, omega: 2, guide: 'groove', mass: 0.2 };
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, CORIOLIS);
  await openAdvanced(page);
  // Gösteri sonu, en uzun oklar, merkeze yakın içe giden blok, duran blok, serbest disk.
  const states: CoriolisParams[] = [
    END,
    { ...END, r: 0.9, v: 0.8, omega: 2.25 },
    { ...END, r: 0.1, v: -0.8, omega: 2.25 },
    { ...END, r: 0.5, v: 0 },
    { ...END, guide: 'free' },
  ];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await pickOption(page, state.guide === 'groove' ? 'Olukta blok' : 'Serbest disk');
      await slider(page, CORIOLIS, 0).fill(String(state.r));
      await slider(page, CORIOLIS, 1).fill(String(state.v));
      await slider(page, CORIOLIS, 2).fill(String(state.omega));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      await canvas(page).scrollIntoViewIfNeeded();
      const lines = bandLines(coriolisSim.solve({ ...state })).map(({ text }) => squash(text));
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

test('iki görev: gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet her kontrolü izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, CORIOLIS);
  const [r, v, omega] = [0, 1, 2].map((index) => slider(page, CORIOLIS, index)) as [ReturnType<typeof slider>, ReturnType<typeof slider>, ReturnType<typeof slider>];
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: typeof r, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (x: number) => box.x + 8 + ((x - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(v, -0.5);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await expect(v).toHaveAttribute('aria-valuetext', /^0,5\sm\/s içe$/);
  await drag(v, 0.2);
  await drag(omega, 2.25);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, CORIOLIS);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(r).toHaveValue('0.2');
  await v.focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
  await expect(v).toHaveValue('-0.3');
  await expect(taskState(page, 0)).toHaveText('✓');
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
  await r.focus();
  await page.keyboard.press('End');
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: CoriolisParams) => expect(status).toHaveText(summaryText(state, coriolisSim.solve({ ...state }), false));
  await says({ ...END, r: 0.9, v: -0.1 });
  await omega.fill('1');
  await says({ ...END, r: 0.9, v: -0.1, omega: 1 });
  await openAdvanced(page);
  await page.locator('.controls').getByRole('slider', { name: /Kütle/ }).fill('0.5');
  await says({ ...END, r: 0.9, v: -0.1, omega: 1, mass: 0.5 });
  await pickOption(page, 'Serbest disk');
  await says({ ...END, r: 0.9, v: -0.1, omega: 1, mass: 0.5, guide: 'free' });
});

test('kilitli kapıda ok, iz ve değer yok; kapıdan sonra gösteri sonu durağan karedir ve iki ok da çizilidir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(CORIOLIS.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  await expect.poll(() => drawn(page)).toEqual(['ω']);
  const probe = async (name: string) =>
    (await page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name)).replace('#', '').match(/../g)!.map((hex) => Number.parseInt(hex, 16)) as [number, number, number];
  const colors = [await probe('--c-dynamic'), await probe('--c-mark'), await probe('--c-static'), await probe('--c-elevation')];
  const counts = async () => {
    const pixels = await readPixels(page, 0, 0, size.width, size.height);
    return colors.map((color) => pixels.filter((p) => p[3] > 200 && Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 30).length);
  };
  expect(await counts()).toEqual([0, 0, 0, 0]);
  expect(await tableOf(page)).toEqual(['—', '—', '—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Oklar ve değerler tahminden sonra görünür\.$/);

  await predictOn(page, CORIOLIS);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, CORIOLIS)).toHaveValue('0.8');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['Coriolis = 2,00 m/s²', 'merkezcil = 3,20 m/s²', '2ωv', 'ω²r']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  for (const count of await counts()) expect(count).toBeGreaterThan(80);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
