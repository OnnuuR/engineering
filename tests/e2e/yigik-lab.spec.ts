import { expect, test, type Page } from './support/test';
import { HEAT_SCALE, LEGEND } from '@/components/sims/lumped/renderer';
import { computeLayout } from '@/components/sims/lumped/geometry';
import { readoutRows, stageLabel, summaryText } from '@/components/sims/lumped/text';
import { lumpedSim, type LumpedParams, type Medium } from '@/lib/sim/lumped.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { openDoors } from './support/doors';
import { LUMPED } from './support/pages/yigik-sistem-analizi-ve-biot-sayisi';
import { applyWideText } from './support/wide-text';

/**
 * Üç küre görünümünün yalnızca tarayıcıda görülen yanları. Halkaların yeri ve sayısı, ölçek ve bütün ızgaradaki yazı
 * çakışmaları birim testlerindedir (`tests/unit/lumped-view.test.ts`).
 */
const MEDIUM: Readonly<Record<Medium, string>> = { hava: 'Durgun hava', uflenen: 'Üflenen hava', su: 'Akan su' };
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const radio = (page: Page, medium: Medium) => page.getByRole('radio', { name: MEDIUM[medium] });
const tableOf = (page: Page) => page.locator('.readout tbody tr').evaluateAll((rows) => rows.map((row) => [...row.children].map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim())));
const expected = (p: LumpedParams, locked = false) => readoutRows(lumpedSim.solve({ ...p }), locked).map((row) => [row.label, ...row.cells].map(squash));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
async function set(page: Page, { time, medium, d }: LumpedParams): Promise<void> {
  await slider(page, LUMPED).fill(String(time));
  await radio(page, medium).check({ force: true });
  await slider(page, LUMPED, 1).fill(String(d));
}
const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, kürelere binmez; değerler tablodakidir; formüller sığar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, LUMPED);
  // Kutusuna sığmayan formül yana kayar, ama bunu gösteren bir işaret yoktur: öğrenci kesik formülü tam sanır.
  await openDoors(page);
  const formulas = await page.evaluate(async () => {
    for (const step of document.querySelectorAll<HTMLDetailsElement>('main details')) step.open = true;
    await document.fonts.ready;
    return [...document.querySelectorAll('main .katex-display')]
      .filter((node) => node.checkVisibility())
      .map((node) => ({ latex: node.querySelector('annotation')?.textContent ?? '', over: node.scrollWidth - node.clientWidth }));
  });
  expect(formulas).toHaveLength(10);
  expect(formulas.filter(({ over }) => over > 0)).toEqual([]);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of [{ time: 0.5, medium: 'su', d: 4 }, { time: 1.95, medium: 'hava', d: 9.5 }, { time: 0.05, medium: 'uflenen', d: 1.5 }] satisfies LumpedParams[]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await set(page, state);
      const rows = expected(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      // Kesitlerin üstündeki ve altındaki sayılar tablonun hücreleridir; birimi tabloda satır başlığı taşır.
      const values = [...rows[1]!.slice(1).map((bi) => `Bi ${bi}`), ...rows.slice(2, 4).flatMap((row) => row.slice(1).map((value) => `${value} °C`))];
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(values));
      const { width, height } = await sizeOf(page);
      const l = computeLayout(width, height);
      const { texts } = await recordedFrame(page);
      const found: string[] = [];
      const cross = (a: { left: number; right: number; top: number; bottom: number }, b: typeof a) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) if (cross(a, b)) found.push(`"${a.text}" ile "${b.text}"`);
        for (const { x } of l.centers) if (cross(a, { left: x - l.radius, right: x + l.radius, top: l.y - l.radius, bottom: l.y + l.radius })) found.push(`"${a.text}" kürenin üstünde`);
        if (a.left < -0.5 || a.right > width + 0.5) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: çap fareyle, ortam ve süre klavyeyle; özet her kontrolü izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, LUMPED);
  const summary = page.locator('.view > [role="status"]');
  const says = (p: LumpedParams) => expect(summary).toHaveText(summaryText(p, lumpedSim.solve({ ...p }), false));

  const size = slider(page, LUMPED, 1);
  await size.scrollIntoViewIfNeeded();
  const box = (await size.boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value - 1) / 9) * (box.width - 16);
  await page.mouse.move(at(4), box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(at(2), box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(size).toHaveValue('2');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await says({ time: 0.7, medium: 'hava', d: 2 });

  // Radyo düğmeleri ok tuşuyla gezilir: durgun hava, üflenen hava, akan su.
  await radio(page, 'hava').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(radio(page, 'su')).toBeChecked();
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await says({ time: 0.7, medium: 'su', d: 2 });
  await slider(page, LUMPED).focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
  await expect(slider(page, LUMPED)).toHaveValue('1.15');
  await expect(slider(page, LUMPED)).toHaveAttribute('aria-valuetext', '1,15 zaman sabiti');
  await expect(taskState(page, 1)).toHaveText('✓');
  await says({ time: 1.15, medium: 'su', d: 2 });
});

test('kilitli kapıda halka ve değer yok; açılınca gösteri sonu durağan karedir; renkler lejanttakilerdir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(LUMPED.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['bakır', 'çelik', 'patates', 'durgun hava, çap 4 cm', 'başta 80 °C', 'ortam 20 °C']);
  const start: LumpedParams = { time: 0, medium: 'hava', d: 4 };
  expect(await tableOf(page)).toEqual(expected(start, true));
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(start, lumpedSim.solve({ ...start }), true));
  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  const near = (a: readonly number[], b: readonly number[], slack: number) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) < slack;
  /** Bir kürenin merkezinden sağa, yüzeye dek bir satır pikseldeki açık renkli (halka) piksel sayısı ve merkezin rengi */
  const radius = async (i: number) => {
    const row = await readPixels(page, Math.round(l.centers[i]!.x), Math.round(l.y), Math.floor(l.radius) - 1, 1);
    return { light: row.filter(([r, g, b]) => Math.min(r!, g!, b!) > 185).length, center: row[0]! };
  };
  const hot = rgb(HEAT_SCALE[1]);
  for (const i of [0, 1, 2]) {
    const { light, center } = await radius(i);
    expect([light, near(center, hot, 6)], `kilitli, küre ${i}`).toEqual([0, true]);
  }
  // Lejanttaki şeridin sıcak ucu tuvaldeki 80 °C'nin rengidir; halka işareti yazı rengindedir.
  const swatch = (name: string, property: 'backgroundImage' | 'borderTopColor') => page.locator(`.legend .swatch--${name}`).evaluate((el, key) => getComputedStyle(el)[key as 'backgroundImage'], property);
  expect(await swatch('heat', 'backgroundImage')).toBe(`linear-gradient(90deg, rgb(${rgb(HEAT_SCALE[0]).join(', ')}), rgb(${hot.join(', ')}))`);
  expect(await swatch('ring', 'borderTopColor')).toBe('rgb(232, 237, 247)');

  await predictOn(page, LUMPED);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, LUMPED)).toHaveValue('0.7');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['süre 28 dk', 'τ = 40 dk', '49,8 °C', '50,0 °C', '55,1 °C', 'Bi 0,00017', 'Bi 0,004', 'Bi 0,13']));
  expect(await tableOf(page)).toEqual(expected({ ...start, time: 0.7 }));
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
  for (const i of [0, 1, 2]) expect((await radius(i)).light, `gösteri sonu, küre ${i}`).toBe(0);

  // Aynı küreler akan suda: bakır halkasız, çelikte ve patateste halka; patatesin merkezi hâlâ 80 °C'nin renginde.
  await page.getByRole('button', { name: 'Akan suda yarım τ', exact: true }).click();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['süre 12 s', 'τ = 24 s', '57,1 °C', '73,1 °C', '80,0 °C']));
  const [cu, ss, po] = [await radius(0), await radius(1), await radius(2)];
  expect(cu.light).toBe(0);
  expect([ss.light > 0, po.light > 0, near(po.center, hot, 6), near(cu.center, hot, 40)]).toEqual([true, true, true, false]);
  await expect(canvas(page)).toHaveAttribute('aria-label', /bakırda 0, çelikte 2, patateste 4;/);
});
