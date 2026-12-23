import { expect, test, type Locator, type Page } from './support/test';
import { computeLayout, quickness, stripX, topX, type Layout } from '@/components/sims/weld/geometry';
import { collisions, type SceneState } from '@/components/sims/weld/labels';
import { LEGEND, STEEL } from '@/components/sims/weld/renderer';
import { readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/weld/text';
import { tailLength } from '@/lib/physics/weld';
import { weldSim, type WeldParams } from '@/lib/sim/weld.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { ITAB, heatInput, preheat } from './support/pages/isidan-etkilenen-bolge';
import { applyWideText } from './support/wide-text';

/**
 * Kaynak görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri bütün ayarlarda birim
 * testlerindedir (`tests/unit/weld-view.test.ts`).
 */
const thickness = (page: Page) => slider(page, ITAB);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = async (page: Page) => (await page.locator('.readout tbody td').allTextContents()).map(squash);
const solve = (p: WeldParams) => weldSim.solve({ ...p });
const rowsOf = (p: WeldParams, locked = false) => readoutRows(solve(p), locked).map(({ value }) => squash(value));
const sceneOf = (p: WeldParams): SceneState => sceneState(p, solve(p), false);
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page): Promise<Layout> => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};

const SHOWN: WeldParams = { t: 30, heat: 1, t0: 20 };
/** Gösteri sonu; en uzun kuyruk ve en geniş ITAB; en kısa kuyruk ve en dar ITAB; ara bir ayar. */
const STATES: readonly WeldParams[] = [SHOWN, { t: 10, heat: 1.2, t0: 150 }, { t: 30, heat: 0.6, t0: 20 }, { t: 14, heat: 0.9, t0: 40 }];

test('kaynağın kuyruğu 320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, ITAB);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await thickness(page).fill(String(state.t));
      await heatInput(page).fill(String(state.heat));
      await preheat(page).fill(String(state.t0));
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      // Süre ve ITAB'ın genişliği tuvalde de tablodaki yazımıyladır; kalınlık kaydırıcınınkidir.
      for (const value of [`${rows[0]}$`, `${rows[2]}$`, `${state.t} mm$`])
        await expect.poll(async () => (await drawn(page)).filter((text) => new RegExp(`(?:^| )${value}`, 'u').test(text)), { message: `${where} ${value}` }).toHaveLength(1);
      const { texts } = await recordedFrame(page);
      expect(collisions(await layoutOf(page), sceneOf(state), texts.map((text) => ({ text: text.text, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('kaynağın kuyruğu: iki görev gösteri sonundan tamamlanır, fareyle ve klavyeyle; ekran okuyucu özeti izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, ITAB);
  await expect.poll(() => tableOf(page)).toEqual(rowsOf(SHOWN));
  const press = async (control: Locator, key: string, times = 1) => {
    await control.focus();
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  const drag = async (control: Locator, id: string, to: number) => {
    await control.scrollIntoViewIfNeeded();
    const { min, max } = weldSim.range(id, {});
    const box = (await control.boundingBox())!;
    const at = (value: number) => box.x + 8 + ((value - min) / (max - min)) * (box.width - 16);
    const y = box.y + box.height / 2;
    await page.mouse.move(at(Number(await control.inputValue())), y);
    await page.mouse.down();
    await page.mouse.move(at(to), y, { steps: 6 });
    await page.mouse.up();
    await expect(control).toHaveValue(String(to));
  };
  const status = page.locator('.view > [role="status"]');

  // Isı girdisi klavyeyle sonuna gider: tek başına yetmez. Ön ısıtma fareyle artınca süre 5,5 s'yi geçer.
  await press(heatInput(page), 'ArrowRight', 2);
  await expect(heatInput(page)).toHaveValue('1.2');
  await expect.poll(() => tableOf(page)).toEqual(rowsOf({ ...SHOWN, heat: 1.2 }));
  await expect(status).toHaveText(summaryText(solve({ ...SHOWN, heat: 1.2 }), false));
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(preheat(page), 't0', 140);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(status).toHaveText(summaryText(solve({ t: 30, heat: 1.2, t0: 140 }), false));

  // İnce levhada az ısı: levha fareyle 12 mm'ye iner, ısı girdisi ve ön ısıtma klavyeyle azalır.
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(thickness(page), 't', 12);
  await press(heatInput(page), 'ArrowLeft', 4);
  await press(preheat(page), 'Home');
  await expect.poll(() => tableOf(page)).toEqual(rowsOf({ t: 12, heat: 0.8, t0: 20 }));
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(status).toHaveText(summaryText(solve({ t: 12, heat: 0.8, t0: 20 }), false));
});

test('kaynağın kuyruğu: kilitli kapıda kuyruk, iz, renk ve yazı yok; gösteri sonu durağan bir karedir, renkler açıklamadakilerdir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await recordCanvas(page);
  await page.goto(ITAB.url);
  await canvas(page).scrollIntoViewIfNeeded();
  expect(await tableOf(page)).toEqual(['—', '—', '—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solve({ ...SHOWN, t: 10 }), true));
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d\ss(?!\p{L})|sert|yumuşak|soğu/u);
  expect(await drawn(page)).toEqual([]);

  const l = await layoutOf(page);
  type Color = readonly [number, number, number];
  const colorAt = async (x: number, y: number): Promise<Color> => {
    const [pixel] = await readPixels(page, Math.floor(x), Math.floor(y), 1, 1);
    return [pixel![0], pixel![1], pixel![2]];
  };
  const near = (a: Color, b: Color, slack = 12) => a.every((channel, i) => Math.abs(channel - b[i]!) <= slack);
  const hex = (color: string): Color => [1, 3, 5].map((from) => Number.parseInt(color.slice(from, from + 2), 16)) as unknown as Color;
  /** Modelin verdiği yerler: arkın `behind` mm arkası, eksende; eksenden `side` mm yanda */
  const above = (behind: number, side = 0) => colorAt(topX(l, -behind), l.top.axis + side * l.top.scale);
  const below = (side: number) => colorAt(l.section.axis + side * l.section.scale, l.section.surface + 4);

  // Kilitliyken ark parlaktır; kuyruğun, izin ve kesitteki sınırların yerinde yalnızca çelik vardır.
  const steel = hex(STEEL.fill);
  await expect.poll(async () => near(await above(0), [255, 255, 255])).toBe(true);
  for (const color of [await above(12), await above(30), await above(60), await above(200), await above(200, 6.5), await below(0), await below(6.5)]) expect(near(color, steel), color.join()).toBe(true);
  expect((await colorAt(l.strip.left + 4, l.strip.top + 5)).every((channel) => channel < 60)).toBe(true);

  await predictOn(page, ITAB);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(thickness(page)).toHaveValue('30');
  await expect.poll(() => tableOf(page)).toEqual(rowsOf(SHOWN));
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solve(SHOWN), false));
  await expect.poll(async () => (await drawn(page)).some((text) => text.endsWith(rowsOf(SHOWN)[0]!))).toBe(true);

  const swatch = (name: string, property: 'backgroundColor' | 'backgroundImage') => page.locator(`.legend .swatch--${name}`).evaluate((el, key) => getComputedStyle(el)[key], property);
  const rgb = (css: string): Color[] => [...css.matchAll(/rgba?\((\d+), (\d+), (\d+)/g)].map((match) => [Number(match[1]), Number(match[2]), Number(match[3])]);
  const plain = async (name: string) => rgb(await swatch(name, 'backgroundColor'))[0]!;
  const { weld, bead, outer, t85 } = sceneOf(SHOWN);
  const [melted, from, to] = [1500, 800, 500].map((temperature) => tailLength(weld, temperature)) as [number, number, number];
  // Kuyruk: erimiş metal, 800 °C'nin üstü, 800-500 °C arası; ardından iz. Renkler lejantınkidir.
  const parts = [['liquid', 0.85 * melted], ['hot', (melted + from) / 2], ['band', (from + to) / 2], ['bead', to + 20]] as const;
  for (const [name, behind] of parts) expect(near(await above(behind), await plain(name)), name).toBe(true);
  // ITAB'ın rengi izde, kesitte ve renk ölçeğinde işaretin yanında aynıdır.
  const middle = (bead + outer) / 2;
  const haz = await below(middle);
  expect(near(await above(200, middle), haz), 'iz').toBe(true);
  expect(near(await colorAt(stripX(l, quickness(t85)) + 4, l.strip.top + 5), haz), 'ölçek').toBe(true);
  expect(near(await below(0), await plain('bead')), 'dikiş').toBe(true);
  // Ölçeğin iki ucu, lejanttaki geçişin iki ucudur: solda sert, sağda yumuşak.
  const [hard, soft] = rgb(await swatch('haz', 'backgroundImage')) as [Color, Color];
  expect([near(await colorAt(l.strip.left + 1, l.strip.top + 5), hard), near(await colorAt(l.strip.right - 2, l.strip.top + 5), soft)]).toEqual([true, true]);
  expect(near(hard, soft, 60)).toBe(false);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));

  // Durağan kare: hareket azaltılmışken gösteri sonu değişmez.
  const digest = () => digestPixels(page, 0, 0, l.width, l.height);
  const still = await digest();
  await page.clock.runFor(5000);
  expect(await digest()).toBe(still);
  // Aynı dikiş ince levhada: arkın 60 mm arkası, dikiş renginden kuyruğun turuncusuna döner.
  expect(near(await above(60), await plain('bead'))).toBe(true);
  await page.locator('.controls').getByRole('button', { name: 'İnce levha', exact: true }).click();
  await expect.poll(async () => near(await above(60), await plain('band'))).toBe(true);
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solve({ ...SHOWN, t: 10 }), false));
});
