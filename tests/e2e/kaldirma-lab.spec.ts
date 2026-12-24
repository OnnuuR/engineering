import { expect, test, type Page } from './support/test';
import { computeLayout, pixelX, pixelY } from '@/components/sims/buoyancy/geometry';
import { LEGEND } from '@/components/sims/buoyancy/renderer';
import { readoutRows, summaryText } from '@/components/sims/buoyancy/text';
import { buoyancySim, type BuoyancyParams } from '@/lib/sim/buoyancy.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openAdvanced, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { BUOYANCY } from './support/pages/kaldirma-kuvveti';
import { asWritten, written } from './support/symbols';
import { applyWideText } from './support/wide-text';

/**
 * Sandaldan suya indirilen cismin yalnızca tarayıcıda görülen yanları. Ölçek, okların yönü ve boyu, taralı alanlar ve
 * yazıların bütün ızgarada çakışmaması birim testlerindedir (`tests/unit/buoyancy-view.test.ts`).
 */
type State = Omit<BuoyancyParams, 'water'> & { water?: BuoyancyParams['water'] };
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const full = (state: State): BuoyancyParams => ({ water: 'fresh', ...state });
const solve = (state: State) => buoyancySim.solve({ ...full(state) });
const rowsOf = (state: State) => readoutRows(full(state), solve(state), false).map((row) => squash(row.value));
const tableOf = async (page: Page) => (await page.locator('.readout tbody td').allTextContents()).map(squash);
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
/** Fikstürdeki sırayla: yol, yoğunluk, hacim */
const [PATH, DENSITY, VOLUME] = [0, 1, 2];
const set = async (page: Page, { path, rho, v }: State) => {
  await slider(page, BUOYANCY, PATH).fill(String(path));
  await slider(page, BUOYANCY, DENSITY).fill(String(rho));
  await slider(page, BUOYANCY, VOLUME).fill(String(v));
};

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, BUOYANCY);
  // Gösteri sonu, en ağır cisim sandalda ve ipte, yüzen iki cisim: ölçü kaplarının yazıları aynı boydadır.
  const states: State[] = [{ path: 100, rho: 2700, v: 3 }, { path: 0, rho: 3000, v: 4 }, { path: 88, rho: 3000, v: 4 }, { path: 100, rho: 900, v: 4 }, { path: 100, rho: 200, v: 1 }];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await set(page, state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      const [weight, , buoyancy, rest, , level] = await tableOf(page);
      await canvas(page).scrollIntoViewIfNeeded();
      const numbers = [weight!.split(' (')[0]!, buoyancy!, `su ${level}`, ...(rest === 'yok' ? [] : [rest!.split(': ')[1]!])];
      await expect.poll(async () => { const texts = await drawn(page); return numbers.filter((value) => !texts.some((text) => text.endsWith(value))); }, { message: where }).toEqual([]);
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

test('iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet her kontrolü izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, BUOYANCY);
  /** Kaydırıcıyı fareyle hedefin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const control = slider(page, BUOYANCY, index);
    await control.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await control.getAttribute('min')), Number(await control.getAttribute('max')), Number(await control.inputValue()), (await control.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // Yoğunluk tek başına yetmez: 3 L'lik cisim 1000 kg/m³'te bile 29,4 N'dur.
  await drag(DENSITY, 1000);
  await expect(slider(page, BUOYANCY, DENSITY)).toHaveValue('1000');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(VOLUME, 4);
  await expect(taskState(page, 0)).toHaveText('✓');
  // Yüzen cisim ipte tam batmaz: ikinci görev sudan yoğun bir cisim ister.
  await drag(PATH, 90);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(DENSITY, 1500);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, BUOYANCY);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, BUOYANCY)).toHaveValue('0');
  await slider(page, BUOYANCY, PATH).focus();
  await page.keyboard.press('End');
  await slider(page, BUOYANCY, VOLUME).focus();
  await page.keyboard.press('End');
  await slider(page, BUOYANCY, DENSITY).focus();
  await page.keyboard.press('Home');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
  await expect(slider(page, BUOYANCY, DENSITY)).toHaveValue('900');
  await expect(taskState(page, 0)).toHaveText('✓');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await slider(page, BUOYANCY, PATH).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = (state: State) => expect(status).toHaveText(summaryText(full(state), solve(state), false));
  await says({ path: 99, rho: 1300, v: 4 });
  await slider(page, BUOYANCY, VOLUME).fill('2');
  await says({ path: 99, rho: 1300, v: 2 });
  await slider(page, BUOYANCY, DENSITY).fill('600');
  await says({ path: 99, rho: 600, v: 2 });
  await openAdvanced(page);
  await page.locator('label.segment', { hasText: 'Deniz suyu' }).click();
  await says({ path: 99, rho: 600, v: 2, water: 'sea' });
});

test('kilitli kapıda kuvvet, su düzeyi okuması ve ölçü kabı yok; gösteri sonu durağan karedir: kaya dipte, su başlangıç çizgisinin altında', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(BUOYANCY.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(async () => (await drawn(page)).sort()).toEqual(['0', '100', '150', '200', '50', 'mm', 'sandal', 'vinç']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Cisim sandalda; hacmi 3\sL, yoğunluğu 2700\skg\/m³\. Kuvvetler, suyun düzeyi ve ölçü kapları tahminden sonra çizilir\.$/);

  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const l = computeLayout(size.width, size.height);
  const colorAt = async (x: number, y: number) => (await readPixels(page, x - 0.5, y - 0.5, 1, 1))[0]!.slice(0, 3) as [number, number, number];
  const blue = ([r, , b]: readonly number[]) => b! - r! > 45;
  /** Kabın sağında, tabandan 165 mm yukarısı: kaya sandaldayken su buradadır (181 mm), dipteyken değil (149 mm). */
  const band = () => colorAt(pixelX(l, 0.39), pixelY(l, 0.165));
  /** Kayanın dipteki yeri: ortasının solu, tabanın 20 mm üstü */
  const bed = () => colorAt(pixelX(l, 0.336) - 14, pixelY(l, 0.02));
  expect(blue(await band())).toBe(true);
  expect(blue(await bed())).toBe(true);

  await predictOn(page, BUOYANCY);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, BUOYANCY)).toHaveValue('100');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['su 32 mm alçaldı', 'W 79,5 N', 'F_k 29,4 N', 'taban 50,0 N', '8,1 L', '3 L', 'başta']));
  expect(await tableOf(page)).toEqual(rowsOf({ path: 100, rho: 2700, v: 3 }));
  expect(blue(await band())).toBe(false);
  expect(blue(await bed())).toBe(false);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Kalan 50,0\sN yükü taban taşıyor\. Su 32\smm alçaldı\. Yandaki iki ölçü kabı: cisim sandaldayken 8,1\sL, suya bırakılınca 3\sL suyun yerini alır\.$/);
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);

  // Lejantın renkleri çizimdekilerdir: iki okun ve başlangıç çizgisinin adı kendi rengiyle yazılır; tarama, hacmin yazısının rengindedir.
  const { texts } = await recordedFrame(page);
  const inkOf = (name: string) => `rgb(${texts.find((item) => item.text.startsWith(name))!.color.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)).join(', ')})`;
  const key = page.locator('.legend[data-sim-key] li');
  expect(await written(key)).toEqual(LEGEND.map(({ text }) => asWritten(squash(text))));
  const swatches = await key.evaluateAll((items) => items.map((item) => { const { backgroundColor, backgroundImage } = getComputedStyle(item.querySelector('.swatch')!); return backgroundImage === 'none' ? backgroundColor : backgroundImage; }));
  expect(swatches.slice(0, 2)).toEqual([inkOf('F_k'), inkOf('W')]);
  expect(swatches[2]).toContain(inkOf('8,1'));
  expect(swatches[3]).toContain(inkOf('başta'));
  expect(new Set(['F_k', 'W', '8,1', 'başta'].map(inkOf)).size).toBe(4);
});
