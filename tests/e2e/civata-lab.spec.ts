import { expect, test, type Page } from './support/test';
import { computeLayout, forceX, sectionOf } from '@/components/sims/boltpreload/geometry';
import { LIGHT } from '@/components/sims/boltpreload/renderer';
import { LEGEND, readoutRows, stageLabel, summaryText } from '@/components/sims/boltpreload/text';
import { boltpreloadSim, type BoltParams } from '@/lib/sim/boltpreload.sim';
import { symbolText } from '@/lib/symbols';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { openDoors } from './support/doors';
import { CIVATA } from './support/pages/civata-on-yuku';
import { applyWideText } from './support/wide-text';

/**
 * Cıvatalı bağlantı görünümünün yalnızca tarayıcıda görülen yanları. Çubukların boyu, okların yönü, boşluk ve bütün
 * ızgaradaki yazı çakışmaları birim testlerindedir (`tests/unit/boltpreload-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const at = (load: number, preload: number, ratio: number): BoltParams => ({ load, preload, ratio });
const solve = (p: BoltParams) => boltpreloadSim.solve({ ...p });
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const cells = (p: BoltParams, locked = false) => readoutRows(solve(p), locked).map(({ value }) => squash(value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page) => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};
async function set(page: Page, { load, preload, ratio }: BoltParams): Promise<void> {
  await slider(page, CIVATA).fill(String(load));
  await slider(page, CIVATA, 1).fill(String(preload));
  await slider(page, CIVATA, 2).fill(String(ratio));
}

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, çubuklara ve kesite binmez; değerler tablodakidir; formüller sığar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, CIVATA);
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
    for (const state of [at(10, 20, 4), at(40, 40, 1), at(40, 0, 4), at(3, 1, 9), at(38, 40, 9)]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await set(page, state);
      const rows = cells(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(['ön yük', `cıvatada ${rows[1]}`, `parçalarda ${rows[2]}`, `P ${state.load} kN`]));
      const l = await layoutOf(page);
      const { top, bottom, arrows } = sectionOf(l, state);
      const solid = [
        { left: l.bars.x, right: l.width - l.bars.x, top: l.bars.top, bottom: l.bars.top + 2 * l.bars.h + l.bars.gap },
        { left: l.cx - l.half, right: l.cx + l.half, top, bottom },
        { left: l.cx - l.bolt.head, right: l.cx + l.bolt.head, top: top - l.bolt.headH, bottom: top },
        ...arrows.map(({ x, from, to }) => ({ left: x - 8, right: x + 8, top: Math.min(from, to), bottom: Math.max(from, to) })),
      ];
      const { texts } = await recordedFrame(page);
      const found: string[] = [];
      const cross = (a: { left: number; right: number; top: number; bottom: number }, b: typeof a) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) if (cross(a, b)) found.push(`"${a.text}" ile "${b.text}"`);
        solid.forEach((box, n) => cross(a, box) && found.push(`"${a.text}" şeklin (${n}) üstünde`));
        if (a.left < -0.5 || a.right > l.width + 0.5) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: oran fareyle, dış yük ve ön yük klavyeyle; ayrılınca uyarı çıkar; özet her kontrolü izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, CIVATA);
  const summary = page.locator('.view > [role="status"]');
  const says = (p: BoltParams) => expect(summary).toHaveText(summaryText(p, solve(p), false));
  await says(at(10, 20, 4));

  // Ön yükü artırmak payı değiştirmez; rijitlik oranını artırmak küçültür.
  await slider(page, CIVATA, 1).fill('30');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await slider(page, CIVATA, 1).fill('20');
  const ratio = slider(page, CIVATA, 2);
  await ratio.scrollIntoViewIfNeeded();
  const box = (await ratio.boundingBox())!;
  const x = (value: number) => box.x + 8 + ((value - 1) / 8) * (box.width - 16);
  await page.mouse.move(x(4), box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x(6), box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(ratio).toHaveValue('6');
  await expect(ratio).toHaveAttribute('aria-valuetext', 'parçalar cıvatadan 6 kat rijit');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await says(at(10, 20, 6));

  await slider(page, CIVATA).focus();
  await expect(page.locator('.alerts .alert')).toHaveCount(0);
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
  await expect(slider(page, CIVATA)).toHaveValue('30');
  await expect(page.locator('.alerts .alert')).toContainText('Parçalar ayrıldı');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await says(at(30, 20, 6));
  await slider(page, CIVATA, 1).focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
  await expect(slider(page, CIVATA, 1)).toHaveValue('29');
  await expect(page.locator('.alerts .alert')).toHaveCount(0);
  await expect(taskState(page, 1)).toHaveText('✓');
  await says(at(30, 29, 6));
});

test('kilitli kapıda çubuk ve değer yok; açılınca gösteri sonu durağan karedir; renkler lejanttakilerdir, ayrılınca ışık sızar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(CIVATA.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['ön yük', 'kuvvet; iki çizik arası 10 kN']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(at(0, 20, 4), solve(at(0, 20, 4)), true));
  const l = await layoutOf(page);
  const near = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) < 12;
  const swatch = async (name: string) =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number);
  const [bolt, clamp, load, light] = [await swatch('bolt'), await swatch('clamp'), await swatch('load'), await swatch('light')];
  /** Çubukların içinden, verilen kuvvetin yerindeki pikselin rengi (0: cıvatanın, 1: parçaların çubuğu) */
  const names = async (row: 0 | 1, ...kn: number[]) => {
    const y = Math.round(l.bars.top + row * (l.bars.h + l.bars.gap) + l.bars.h / 2);
    const found: string[] = [];
    for (const value of kn) {
      const [pixel] = await readPixels(page, Math.round(forceX(l, value)), y, 1, 1);
      found.push(near(pixel!, bolt) ? 'çekme' : near(pixel!, clamp) ? 'basma' : near(pixel!, load) ? 'dış yük' : 'boş');
    }
    return found;
  };
  expect([await names(0, 5, 17, 21.4), await names(1, 5, 15, 21.4)]).toEqual([['boş', 'boş', 'boş'], ['boş', 'boş', 'boş']]);

  await predictOn(page, CIVATA);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, CIVATA)).toHaveValue('10');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['cıvatada 22,0 kN', 'parçalarda 12,0 kN', 'P 10 kN']));
  expect(await tableOf(page)).toEqual(cells(at(10, 20, 4)));
  // Çekme 22 kN'da biter; basma 12 kN'da biter, dış yük oradan 22 kN'a uzanır.
  expect(await names(0, 5, 17, 21.4, 23)).toEqual(['çekme', 'çekme', 'çekme', 'boş']);
  expect(await names(1, 5, 11, 13, 21.4, 23)).toEqual(['basma', 'basma', 'dış yük', 'dış yük', 'boş']);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash).slice(0, LEGEND.length)).toEqual(LEGEND.map(({ text }) => symbolText(squash(text))));
  const digest = () => digestPixels(page, 0, 0, l.width, l.height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);

  // Parçaların birleştiği düzlemde, cıvatadan uzakta: sıkılıyken karanlık, ayrılınca ışık.
  const seam = async () => (await readPixels(page, Math.round(l.cx - l.half + 12), Math.round(l.cy), 1, 1))[0]!;
  expect(near(await seam(), light)).toBe(false);
  await page.getByRole('button', { name: 'Az sıkılmış', exact: true }).click();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['cıvatada 10,0 kN', 'parçalarda 0,0 kN']));
  expect(LIGHT).toBe(`#${light.map((part) => part.toString(16).padStart(2, '0')).join('')}`);
  expect(near(await seam(), light)).toBe(true);
  expect(await names(1, 1, 9, 11)).toEqual(['dış yük', 'dış yük', 'boş']);
});
