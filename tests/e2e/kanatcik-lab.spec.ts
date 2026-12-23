import { expect, test, type Page } from './support/test';
import { arrowsOf, computeLayout, restStrips } from '@/components/sims/fin/geometry';
import { FIXED, LEGEND, readoutRows, summaryText } from '@/components/sims/fin/text';
import { finSim, type FinParams, type Material } from '@/lib/sim/fin.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Rgba } from './support/canvas';
import { activate, openAdvanced, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { FIN } from './support/pages/kanatciklar';
import { applyWideText } from './support/wide-text';

/**
 * Kanatçık görünümünün yalnızca tarayıcıda görülen yanları. Renk geçişinin sıcaklığı, okların yönü ve boyu, çubuk, cetvel
 * ve yazıların bütün ızgarada çakışmaması birim testlerindedir (`tests/unit/fin-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const cellsOf = (state: FinParams) => readoutRows(finSim.solve({ ...state }), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const START: FinParams = { pieces: 1, length: 10, material: 'aluminyum', h: 50 };
/** Gösteri sonu */
const END: FinParams = { ...START, pieces: 2 };
const NAMES: Record<Material, string> = { bakir: 'Bakır', aluminyum: 'Alüminyum', celik: 'Paslanmaz çelik' };
/** Fikstürdeki sırayla */
const [PIECES, LENGTH] = [0, 1];

const setAirflow = (page: Page, h: number) => page.getByRole('slider', { name: /Isı taşınım katsayısı/ }).fill(String(h));
const pickMaterial = (page: Page, material: Material) => page.getByRole('radio', { name: NAMES[material], exact: true }).check({ force: true });

/** Çizimin, modelin verdiği yerlerdeki pikselleri: her kanatçığın kökü ve ucu, köke en yakın okun gövdesi, çubuğun ucunun iki yanı */
async function probes(page: Page, state: FinParams) {
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const l = computeLayout(size.width, size.height);
  const heat = finSim.solve({ ...state }).heat as number;
  const at = async (x: number, y: number): Promise<Rgba> => (await readPixels(page, x, y, 0.5, 0.5))[0]!;
  const fins = [];
  for (const strip of restStrips(l, state)) {
    const [arrow] = arrowsOf(l, strip);
    fins.push({
      root: await at(strip.x + 3, strip.y),
      tip: await at(strip.x + (strip.to - strip.from) * l.perCm - 4, strip.y),
      arrow: await at(arrow!.x, (arrow!.tail + arrow!.tip) / 2),
    });
  }
  const end = l.bar.x + heat * l.bar.perWatt;
  return { fins, bar: [await at(end - 4, l.bar.y + l.bar.height / 2), await at(end + 4, l.bar.y + l.bar.height / 2)] as const };
}
const near = (pixel: Rgba, color: readonly [number, number, number], within = 24): boolean => pixel[3] > 200 && Math.hypot(pixel[0] - color[0], pixel[1] - color[1], pixel[2] - color[2]) < within;

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, FIN);
  await openAdvanced(page);
  // Gösteri sonu, uyuyan uzun çelik, en büyük çubuk, köke sıkışan cetvel ve kök kadar sıcak kısa bakır.
  const states: FinParams[] = [
    END,
    { pieces: 1, length: 20, material: 'celik', h: 50 },
    { pieces: 4, length: 20, material: 'bakir', h: 100 },
    { pieces: 2, length: 10, material: 'celik', h: 100 },
    { pieces: 4, length: 4, material: 'bakir', h: 10 },
  ];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await slider(page, FIN, PIECES).fill(String(state.pieces));
      await slider(page, FIN, LENGTH).fill(String(state.length));
      await pickMaterial(page, state.material);
      await setAirflow(page, state.h);
      const cells = cellsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(cells);
      const [heat, tip, efficiency, piece] = cells as [string, string, string, string];
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`Q = ${heat}`, `uç ${tip}`, `η = ${efficiency}`, `${state.pieces} × ${piece}`, 'duvar 80 °C', 'ℓ']));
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

test('iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet her kontrolü izler, kesilen parça kayarak gelir', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, FIN);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, FIN, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // Malzeme etiketine tıklanır; radyo düğmesinin kendisi görünmez.
  const click = (material: Material) => page.locator('.controls .segment', { hasText: NAMES[material] }).click();
  await click('celik');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(PIECES, 3);
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await click('aluminyum');
  await drag(LENGTH, 6.5);
  await expect(taskState(page, 0)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, FIN);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, FIN)).toHaveValue('1');
  const press = async (index: number, key: string, times: number) => {
    await slider(page, FIN, index).focus();
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  await press(LENGTH, 'ArrowLeft', 2);
  await expect(slider(page, FIN, LENGTH)).toHaveValue('8');
  // Tek parça 8 cm'de 25,4 W atar: görev kısaltmakla bitmez.
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await press(PIECES, 'ArrowRight', 1);
  await expect(taskState(page, 0)).toHaveText('✓');
  await page.getByRole('radio', { name: 'Alüminyum' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Paslanmaz çelik' })).toBeChecked();
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await press(PIECES, 'ArrowRight', 1);
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: FinParams) => expect(status).toHaveText(summaryText(state, finSim.solve({ ...state }), false));
  await says({ pieces: 3, length: 8, material: 'celik', h: 50 });
  await openAdvanced(page);
  await setAirflow(page, 20);
  await says({ pieces: 3, length: 8, material: 'celik', h: 20 });
  await slider(page, FIN, LENGTH).fill('12');
  await says({ pieces: 3, length: 12, material: 'celik', h: 20 });
  await expect(page.locator('.readout p')).toHaveText(FIXED);

  // Hareket açıkken kesilen parça duvara kayar: ilk karelerde ikinci kanatçığın yeri boştur, sonra pembe kökü gelir.
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect.poll(() => tableOf(page)).toEqual(cellsOf(START));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const [, second] = restStrips(computeLayout(size.width, size.height), END);
  const early = await slider(page, FIN).evaluate(
    async (input: HTMLInputElement, spot) => {
      input.value = '2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      const el = document.querySelector('.stage canvas') as HTMLCanvasElement;
      const k = el.width / el.clientWidth;
      return [...el.getContext('2d')!.getImageData(Math.round(spot.x * k), Math.round(spot.y * k), 1, 1).data];
    },
    { x: second!.x + 3, y: second!.y },
  );
  const pink = [244, 114, 182] as const;
  expect(near(early as unknown as Rgba, pink), 'ikinci kanatçık daha yerinde değildir').toBe(false);
  await expect.poll(async () => near((await probes(page, END)).fins[1]!.root, pink)).toBe(true);
  expect(await tableOf(page)).toEqual(cellsOf(END));
});

test('kilitli kapıda sıcaklık, ok ve ısı yok; kapıdan sonra gösteri sonu durağan karedir: iki sıcak kanatçık ve uzayan çubuk', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(FIN.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  await expect.poll(() => drawn(page)).toEqual(['duvar 80 °C', '1 × 10,0 cm']);
  const token = (name: string) => page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name);
  const rgb = (hex: string) => hex.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)) as [number, number, number];
  const [pink, orange, white, dark] = [await token('--c-mark'), await token('--c-dynamic'), await token('--text'), await token('--border')];
  const locked = await probes(page, START);
  expect(near(locked.fins[0]!.root, rgb(dark)) && near(locked.fins[0]!.tip, rgb(dark)), 'kilitli kanatçık renksizdir').toBe(true);
  expect([locked.fins[0]!.arrow, ...locked.bar].some((pixel) => near(pixel, rgb(orange))), 'ok ve çubuk çizilmez').toBe(false);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Sıcaklıklar ve atılan ısı tahminden sonra çizilir\.$/);

  await predictOn(page, FIN);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, FIN)).toHaveValue('2');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['2 × 5,0 cm', 'Q = 43,3 W', 'uç 55,4 °C', 'η = 0,72', 'her yeri 80 °C olsa 60,0 W']));
  expect(await tableOf(page)).toEqual(cellsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', /uzanan 2 alüminyum kanatçık, her biri 5,0\scm\. Uca doğru soğur; uç 55,4\s°C/);
  const { fins, bar } = await probes(page, END);
  expect(fins).toHaveLength(2);
  // Ucun rengi 55,4 °C'ninkidir: pembe ile koyunun arasında, 20 °C'den 80 °C'ye yolun %59'unda.
  const tip = rgb(pink).map((channel, i) => rgb(dark)[i]! + 0.591 * (channel - rgb(dark)[i]!)) as [number, number, number];
  for (const fin of fins) expect([near(fin.root, rgb(pink)), near(fin.tip, tip), near(fin.arrow, rgb(orange))]).toEqual([true, true, true]);
  expect(bar.map((pixel) => near(pixel, rgb(orange)))).toEqual([true, false]);

  // Sayılar lejantın renkleriyle yazılır: sıcaklık pembe, atılan ısı turuncu.
  const { texts } = await recordedFrame(page);
  const colorOf = (text: string) => texts.find((item) => squash(item.text) === text)?.color;
  expect(['uç 55,4 °C', 'duvar 80 °C', 'Q = 43,3 W', 'η = 0,72'].map(colorOf)).toEqual([pink, pink, orange, white]);
  const key = await page.locator('.legend[data-sim-key] li').evaluateAll((items) =>
    items.map((item) => {
      const style = getComputedStyle(item.querySelector('.swatch')!);
      return [item.textContent ?? '', style.backgroundImage === 'none' ? style.backgroundColor : style.backgroundImage, style.borderTopStyle] as const;
    }),
  );
  const css = (hex: string) => `rgb(${rgb(hex).join(', ')})`;
  expect(key.map(([text]) => squash(text))).toEqual(LEGEND.map(({ text }) => squash(text)));
  expect(key.map(([, color]) => color)).toEqual([`linear-gradient(90deg, ${css(pink)}, ${css(dark)})`, css(orange), 'rgba(0, 0, 0, 0)', css(white), 'rgba(0, 0, 0, 0)']);
  expect(key.map(([, , border]) => border)).toEqual(['none', 'none', 'solid', 'none', 'dashed']);

  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
