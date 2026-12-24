import { expect, test, type Page } from './support/test';
import { computeLayout, dbY, omegaX, wallsOf } from '@/components/sims/bode/geometry';
import { collisions } from '@/components/sims/bode/labels';
import { LEGEND } from '@/components/sims/bode/renderer';
import { readoutRows, sceneState, summaryText } from '@/components/sims/bode/text';
import { bodeSim, type BodeParams, type Walls } from '@/lib/sim/bode.sim';
import { formatById } from '@/lib/sim/display';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { BODE } from './support/pages/bode-diyagrami';
import { applyWideText } from './support/wide-text';

/**
 * Bode görünümünün yalnızca tarayıcıda görülen yanları. Eğrinin, topun, çubukların, dalgaların ve okun yeri ile yönü
 * birim testlerindedir (`tests/unit/bode-view.test.ts`); burada gerçek yazı tipi, kaydırıcıların yanında yazan
 * frekanslar, iki görev (fare ve klavye) ve kilitli kapı ile durağan gösteri sonu sınanır.
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const at = (logOmega: number, logCorner: number, walls: Walls): BodeParams => ({ logOmega, logCorner, walls });
const solve = (p: BodeParams) => bodeSim.solve({ ...p });
const expected = (p: BodeParams) => readoutRows(solve(p), false).map((row) => squash(row.value));
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const wallsChoice = (page: Page, walls: Walls) => page.getByRole('radio', { name: walls === 'iki' ? 'İki duvar' : 'Bir duvar', exact: true });
async function set(page: Page, p: BodeParams): Promise<void> {
  await slider(page, BODE, 0).fill(String(p.logOmega));
  await slider(page, BODE, 1).fill(String(p.logCorner));
  await wallsChoice(page, p.walls).check({ force: true });
}
/** Kaydırıcının yanında görünen yazı: parametre log₁₀ω sıfır boydadır, yerinde frekans durur. */
const shownValues = (page: Page) =>
  page.locator('.controls label .value').evaluateAll((values) =>
    values.map((value) => {
      const after = getComputedStyle(value, '::after');
      return `${getComputedStyle(value).fontSize} ${parseFloat(after.fontSize) >= 14 ? 'okunur' : 'küçük'} ${after.content.replace(/^"|"$/g, '').replace(/\s+/g, ' ')}`;
    }),
  );
const frequencies = (p: BodeParams) => (['omega', 'corner'] as const).map((id) => `0px okunur ${squash(formatById(bodeSim, solve(p), id))}`);

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir, kaydırıcıların yanında frekans yazar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, BODE);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const p of [at(1, 0, 'bir'), at(2, 0, 'iki'), at(-1, 1, 'bir'), at(-0.5, 0, 'iki'), at(0.4, 0.4, 'iki'), at(1.7, 0.7, 'bir')]) {
      const where = `${JSON.stringify(p)}${spacing ? ', geniş aralık' : ''}`;
      await set(page, p);
      const rows = expected(p);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      expect(await shownValues(page), where).toEqual(frequencies(p));
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([rows[0], rows[1], `${rows[2]!.replace('−', '')} geride`]));
      const { texts } = await recordedFrame(page);
      const { width, height } = await sizeOf(page);
      const scene = sceneState(p, solve(p), false);
      expect(collisions(computeLayout(width, height), scene, texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev: ilki gösteri sonundan fareyle, ikincisi açılıştan klavyeyle; tek duvar yetmez', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, BODE);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, BODE, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(0, 0.8);
  await expect.poll(async () => Number(await slider(page, BODE, 0).inputValue())).toBeLessThan(1);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(1, 1);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Klavyeyle, açılıştan: tek duvarla 10 rad/s'nin hemen altında −18 dB'ye inilir; ikinci duvar görevi bitirir.
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect.poll(() => tableOf(page)).toEqual(expected(at(1, 0, 'bir')));
  await slider(page, BODE, 0).focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await tableOf(page))[0]).toBe('−18,0 dB');
  await expect(slider(page, BODE, 0)).toHaveAttribute('aria-valuetext', /^7,9\srad\/s$/);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await wallsChoice(page, 'bir').focus();
  await page.keyboard.press('ArrowRight');
  await expect(wallsChoice(page, 'iki')).toBeChecked();
  const end = at(0.9, 0, 'iki');
  await expect.poll(() => tableOf(page)).toEqual(expected(end));
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(end, solve(end), false));
});

test('kilitli kapıda eğri, top, çıkış ve kat yok; açılınca gösteri sonu durağan karedir, renkler lejanttakidir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(BODE.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect
    .poll(async () => (await drawn(page)).filter((text) => text !== '×10'))
    .toEqual(['dB', '0', '−20', '−40', '−60', '−80', 'ω', '0,1', '1', '10', '100 rad/s', 'giriş', 'zaman →, her frekansta 2 tur', 'duvar', 'giriş', '1', 'çıkış', 'çıkış']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /^Boş bir Bode diyagramı.*tahminden sonra görünür\.$/);
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  const colorOf = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const colors = { output: await colorOf('output'), input: await colorOf('input'), corner: await colorOf('corner'), wall: await colorOf('wall') };
  const wall = wallsOf(l, { corner: 1, stages: 1 })[0]!;
  /**
   * Modelin verdiği yerler: topun gösteri sonundaki ve düzlükteki gövdesi (eğrinin altında, raydan ve basamaktan uzakta),
   * çubukların başı, köşenin noktası, bir tuğla
   */
  const spots = {
    ball: [omegaX(l, 100) - 4, dbY(l, -40) + 3],
    flat: [omegaX(l, 0.1) + 3, dbY(l, 0) + 3],
    corner: [omegaX(l, 1), dbY(l, 0)],
    output: [l.bars.x + 1.4, l.bars.output + l.bars.h / 2],
    beyond: [l.bars.x + 5, l.bars.output + 1.5],
    input: [l.bars.x + l.bars.w - 3, l.bars.input + l.bars.h / 2],
    brick: [wall.x + 3, wall.y + 4],
  } as const;
  const closest = async (spot: keyof typeof spots): Promise<string> => {
    const [pixel] = await readPixels(page, spots[spot][0], spots[spot][1], 0.5, 0.5);
    const near = Object.entries(colors).filter(([, [r, g, b]]) => Math.hypot(pixel![0] - r, pixel![1] - g, pixel![2] - b) < 30);
    return near[0]?.[0] ?? 'boş';
  };
  const look = async () => Object.fromEntries(await Promise.all(Object.keys(spots).map(async (spot) => [spot, await closest(spot as keyof typeof spots)] as const)));
  expect(await look()).toEqual({ ball: 'boş', flat: 'boş', corner: 'boş', output: 'boş', beyond: 'boş', input: 'input', brick: 'wall' });

  await predictOn(page, BODE);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, BODE)).toHaveValue('2');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['−40,0 dB', '0,010', '89° geride', '1/100', '÷10', 'ω_k = 1 rad/s']));
  expect(await tableOf(page)).toEqual(expected(at(2, 0, 'bir')));
  expect(await look()).toEqual({ ball: 'output', flat: 'boş', corner: 'corner', output: 'output', beyond: 'boş', input: 'input', brick: 'wall' });
  await expect(canvas(page)).toHaveAttribute('aria-label', /genlik eğrisi −40,0\sdB, çıkışın genliği girişin 0,010 katı, çıkış 89° geride\.$/);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await digestPixels(page, 0, 0, width, height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, width, height)).toBe(still);

  // Ana etki 390 px telefonda: top bir basamak (en az 50 px) indi, çıkış çubuğu 20 px'ten 2 px'e kısaldı.
  expect(dbY(l, -40) - dbY(l, -20)).toBeGreaterThanOrEqual(50);
  expect(l.bars.w).toBeGreaterThanOrEqual(200);
  await page.locator('.controls').getByRole('button', { name: 'Düzlükte', exact: true }).click();
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['0,0 dB', '1,00']));
  expect(await look()).toMatchObject({ ball: 'boş', flat: 'output', output: 'output', beyond: 'output' });
});
