import { expect, test, type Page } from './support/test';
import { computeLayout, place, shares } from '@/components/sims/ottodiesel/geometry';
import { collisions } from '@/components/sims/ottodiesel/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/ottodiesel/text';
import { ottodieselSim, type OttoDieselParams } from '@/lib/sim/ottodiesel.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { OTTO } from './support/pages/otto-ve-diesel-cevrimleri';
import { applyWideText } from './support/wide-text';

/**
 * Otto-Diesel görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri birim testlerindedir
 * (`tests/unit/ottodiesel-view.test.ts`).
 */
const diesel = (page: Page) => slider(page, OTTO, 0);
const otto = (page: Page) => slider(page, OTTO, 1);
const heat = (page: Page) => slider(page, OTTO, 2);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const cellsOf = (state: OttoDieselParams) => readoutRows(ottodieselSim.solve({ ...state }), false).flatMap((row) => [row.otto, row.diesel]).map(squash);
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

/** Gösteri sonu; iki tepe aynı yükseklikte; en yüksek duvar; en alçak duvar, en kısa çatı. */
const STATES: readonly OttoDieselParams[] = [
  { ro: 10, rd: 10, q: 800 },
  { ro: 10, rd: 19, q: 800 },
  { ro: 12, rd: 22, q: 1200 },
  { ro: 6, rd: 22, q: 400 },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, çevrimlere ve cetvellere binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, OTTO);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await otto(page).fill(String(state.ro));
      await diesel(page).fill(String(state.rd));
      await heat(page).fill(String(state.q));
      const cells = cellsOf(state);
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(cells);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect
        .poll(() => drawn(page), { message: where })
        .toEqual(expect.arrayContaining([`Otto: ${cells[0]} dilim`, `Diesel: ${cells[1]} dilim`, cells[2], cells[3]]));
      const size = await sizeOf(page);
      const { texts } = await recordedFrame(page);
      const scene = sceneState(state, ottodieselSim.solve({ ...state }), false);
      expect(collisions(computeLayout(size.width, size.height), scene, texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: oranlar klavyeyle, ısı fareyle; tablo ve ekran okuyucu özeti izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, OTTO);
  await expect(page.locator('.readout thead th')).toHaveText(['Büyüklük', 'Otto', 'Diesel']);
  await expect.poll(async () => tableOf(page)).toEqual(cellsOf({ ro: 10, rd: 10, q: 800 }));

  // Oran 8'e inince verim de iş de azalır; ısı artınca yalnızca iş geri gelir.
  await otto(page).focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(otto(page)).toHaveValue('8');
  await expect.poll(async () => (await tableOf(page)).slice(2, 6)).toEqual(['%56,5', '%53,1', '452 kJ/kg', '424 kJ/kg']);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await heat(page).scrollIntoViewIfNeeded();
  const box = (await heat(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value - 400) / 800) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(800), y);
  await page.mouse.down();
  await page.mouse.move(at(1000), y, { steps: 6 });
  await page.mouse.up();
  await expect(heat(page)).toHaveValue('1000');
  await expect.poll(async () => (await tableOf(page)).slice(2, 6)).toEqual(['%56,5', '%51,6', '565 kJ/kg', '516 kJ/kg']);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Otto en üstte; Diesel aynı ısıda 18'de henüz öne geçmez, 19'da geçer.
  await otto(page).focus();
  await page.keyboard.press('End');
  await expect(otto(page)).toHaveValue('12');
  await diesel(page).focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
  await expect(diesel(page)).toHaveValue('18');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await tableOf(page)).slice(2, 4)).toEqual(['%63,0', '%63,8']);
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(ottodieselSim.solve({ ro: 12, rd: 19, q: 1000 }), false));
});

test('kilitli kapıda çevrim ve verim yok; gösteri sonu durağan bir karedir, duvar, çatı ve çubuklar lejantın rengindedir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(OTTO.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['P (MPa)', '0', '2', '4', '6', '8', '10', 'v', 'Otto', 'Diesel', 'Verim']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d|Otto|Diesel/);

  const { width, height } = await sizeOf(page);
  const l = computeLayout(width, height);
  /** Lejanttaki rengin tuvaldeki bir noktanın çevresindeki 3 × 3 karede kapladığı piksel sayısı */
  const painted = async (name: string, x: number, y: number) => {
    const css = await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor);
    const [r, g, b] = css.match(/\d+/g)!.map(Number) as [number, number, number];
    return (await readPixels(page, x - 1, y - 1, 3, 3)).filter((p) => p[3] > 200 && Math.abs(p[0] - r) + Math.abs(p[1] - g) + Math.abs(p[2] - b) < 40).length;
  };
  /** Gösteri sonunda: duvarın ortası (4,4 MPa), çatının başı, iki çubuğun payları, cetvelin ilk dilimi */
  const scene = sceneState({ ro: 10, rd: 10, q: 800 }, ottodieselSim.solve({ ro: 10, rd: 10, q: 800 }), false).cycles!;
  const [wall, roof] = [place(l, [scene.otto.corners[1][0], 3400]), place(l, scene.diesel.corners[1])];
  const [mine, yours] = [shares(l, 'otto', scene.otto.efficiency), shares(l, 'diesel', scene.diesel.efficiency)];
  const middle = (rect: { x: number; y: number; w: number; h: number }) => [rect.x + rect.w / 2, rect.y + rect.h / 2] as const;
  const probe = async () => [
    await painted('in', wall[0], wall[1]), await painted('in', roof[0] + 8, roof[1]), await painted('work', ...middle(mine.work)), await painted('out', ...middle(mine.lost)),
    await painted('work', ...middle(yours.work)), await painted('out', ...middle(yours.lost)), await painted('air', l.plot.x + 6, l.rulers.y + 5),
  ];
  expect(await probe()).toEqual([0, 0, 0, 0, 0, 0, 0]);

  await predictOn(page, OTTO);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(diesel(page)).toHaveValue('10');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['%60,2', '%53,1', 'Otto: 10 dilim', 'Diesel: 10 dilim']));
  for (const pixels of await probe()) expect(pixels).toBeGreaterThanOrEqual(9);
  // İki payın sınırı: Otto'nun çubuğunda yeşil, Diesel'inkinden en az 14 piksel ileridedir.
  expect(mine.work.w - yours.work.w).toBeGreaterThan(14);
  const between = (mine.lost.x + yours.lost.x) / 2;
  expect([await painted('work', between, mine.work.y + 7), await painted('out', between, yours.work.y + 7)]).toEqual([9, 9]);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
});
