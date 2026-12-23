import { expect, test, type Page } from './support/test';
import { computeLayout, polar, type Layout } from '@/components/sims/springback/geometry';
import { LEGEND } from '@/components/sims/springback/renderer';
import { SHEET_HEADS, readoutRows, summaryText } from '@/components/sims/springback/text';
import { springbackSim, type SpringbackParams } from '@/lib/sim/springback.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Rgba } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { GERI_YAYLANMA, angleCells, bend } from './support/pages/geri-yaylanma';
import { applyWideText } from './support/wide-text';

/**
 * Bükme görünümünün yalnızca tarayıcıda görülen yanları. Kolların, okların ve iletkinin yönü ile yazıların bütün ızgarada
 * çakışmaması birim testlerindedir (`tests/unit/springback-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const solve = (state: SpringbackParams) => springbackSim.solve({ ...state });
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const rowsOf = (state: SpringbackParams) => readoutRows(solve(state), false).flatMap(({ cells }) => cells.map(squash));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page): Promise<Layout> => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};
/** Fikstürdeki sırayla */
const [RELEASE, RADIUS, DIE] = [0, 1, 2];
const START: SpringbackParams = { release: 0, radius: 30, die: 90 };
const END: SpringbackParams = { ...START, release: 100 };

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; açılar tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, GERI_YAYLANMA);
  // Gösteri sonu; en uzun sayılar; en yatık kol ("geri yaylanma"ya en az yer); iki ok birden; yük dururken.
  const states: SpringbackParams[] = [END, { release: 100, radius: 40, die: 120 }, { release: 100, radius: 40, die: 80 }, { release: 50, radius: 40, die: 100 }, { release: 0, radius: 40, die: 120 }];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await bend(page, state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      const angles = (await angleCells(page).allTextContents()).map(squash);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(['Kalıp', `${state.die}°`, 'Çelik', 'Alüminyum', ...angles]));
      const { texts, width } = await recordedFrame(page);
      const { height } = await layoutOf(page);
      const found: string[] = [];
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) {
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) found.push(`"${a.text}" ile "${b.text}"`);
        }
        if (a.left < -0.5 || a.right > width + 0.5 || a.top < 0 || a.bottom > height) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      // Üç sütunlu tablo dar kutuya sığar; geniş aralıkta kendi kutusunun içinde kayabilir. Sayfa yana taşmaz.
      if (!spacing) expect(await page.locator('.lab [data-sim-readout]').evaluate((el) => el.scrollWidth - el.clientWidth), where).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan fareyle ve klavyeyle tamamlanır; geri yaylanma kadar eklemek yetmez; özet her kontrolü izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, GERI_YAYLANMA);
  await expect.poll(() => tableOf(page)).toEqual(rowsOf(END));
  const [release, radius, die] = [RELEASE, RADIUS, DIE].map((index) => slider(page, GERI_YAYLANMA, index)) as [ReturnType<typeof slider>, ReturnType<typeof slider>, ReturnType<typeof slider>];

  // Alüminyumun geri yaylanması 16,1°: kalıbı 106° yapmak onu 87,0°'ye getirir, görev tamamlanmaz.
  await die.fill('106');
  await expect(angleCells(page).nth(2)).toHaveText('87,0°');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await die.scrollIntoViewIfNeeded();
  const box = (await die.boundingBox())!;
  const at = (value: number) => box.x + 8 + ((value - 80) / 40) * (box.width - 16);
  await page.mouse.move(at(106), box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(at(110), box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(die).toHaveValue('110');
  await expect(angleCells(page).nth(2)).toHaveText('90,3°');
  await expect(taskState(page, 0)).toHaveText('✓');

  // Üç sac tek kalıpta: önce yarıçap daralır, sonra kalıbın açısı azalır; ikisi de klavyeyle.
  await radius.focus();
  await page.keyboard.press('Home');
  await expect(radius).toHaveValue('10');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await die.focus();
  for (let i = 0; i < 16; i++) await page.keyboard.press('ArrowLeft');
  await expect(die).toHaveValue('94');
  await expect(angleCells(page)).toHaveText(['92,0°', '90,1°', '88,4°']);
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = (state: SpringbackParams) => expect(status).toHaveText(summaryText(state, solve(state), false));
  await says({ release: 100, radius: 10, die: 94 });
  await release.fill('40');
  await says({ release: 40, radius: 10, die: 94 });
  await radius.fill('26');
  await says({ release: 40, radius: 26, die: 94 });
  await die.fill('117');
  await says({ release: 40, radius: 26, die: 117 });
  await release.fill('0');
  await says({ release: 0, radius: 26, die: 117 });
});

test('kilitli kapıda üç sac kalıpta, açı ve sayı yok; gösteri sonu durağan karedir: her kol tablodaki açısındadır, renkler lejanttakilerdir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(GERI_YAYLANMA.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(page.locator('.readout tbody td')).toHaveCount(18);
  expect(await tableOf(page)).toEqual(Array.from({ length: 18 }, () => '—'));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Üç sac aynı kalıpta, üst üste, 90° bükülü\. Yük kalkınca vardıkları açılar tahminden sonra çizilir\.$/);
  expect(await drawn(page)).toEqual([]);

  const l = await layoutOf(page);
  const key = await page
    .locator('.legend[data-sim-key] li')
    .evaluateAll((items) => items.map((item) => [item.textContent ?? '', getComputedStyle(item.querySelector('.swatch')!).backgroundColor] as const));
  expect(key.map(([text]) => squash(text))).toEqual(LEGEND.map(({ text }) => squash(text)));
  // Tablonun başlıkları da aynı üç rengi taşır.
  const heads = await page
    .locator('.readout thead th:has(.swatch)')
    .evaluateAll((cells) => cells.map((cell) => [(cell.textContent ?? '').trim(), getComputedStyle(cell.querySelector('.swatch')!).backgroundColor] as const));
  expect(heads).toEqual(key.slice(0, 3).map(([, color], i) => [SHEET_HEADS[i]!, color]));
  const colors = key.slice(0, 3).map(([, color]) => color.match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number]);
  expect(new Set(colors.map(String)).size).toBe(3);

  /** Merkezden `r` uzakta, verilen açıdaki pikselin rengi; kolun yarı kalınlığı kadar çevresine bakılır. */
  const near = (pixel: Rgba, color: readonly number[]) => pixel[3] > 200 && color.every((channel, i) => Math.abs(pixel[i]! - channel) < 40);
  const sheetAt = async (degrees: number, r: number) => {
    const [x, y] = polar(l, degrees, r);
    const pixels = await readPixels(page, x - 0.5, y - 0.5, 1, 1);
    return colors.findIndex((color) => pixels.some((pixel) => near(pixel, color)));
  };
  const angles = readoutRows(solve(END), false)[4]!.cells.map((cell) => Number(cell.replace('°', '').replace(',', '.')));
  // Kilitliyken üç açıda da sac yoktur; hepsi 90° çizgisinde, üç renk sırayla görünür.
  for (const angle of angles) expect(await sheetAt(angle, 0.86 * l.arm), String(angle)).toBe(-1);
  const seen = new Set<number>();
  for (let r = 0.5 * l.arm; r < 0.78 * l.arm; r += 3) seen.add(await sheetAt(90, r));
  expect([...seen].filter((index) => index >= 0).sort()).toEqual([0, 1, 2]);

  await predictOn(page, GERI_YAYLANMA);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, GERI_YAYLANMA)).toHaveValue('100');
  await expect.poll(() => tableOf(page)).toEqual(rowsOf(END));
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['geri yaylanma', 'Bükme açısı', '84,3°', '78,7°', '73,9°']));
  // Her kol iletkide tablonun yazdığı açıdadır: o açıda kendi rengi, 90°'de ise artık sac yoktur.
  for (const [i, angle] of angles.entries()) expect(await sheetAt(angle, 0.86 * l.arm), SHEET_HEADS[i]).toBe(i);
  expect(await sheetAt(90, 0.86 * l.arm)).toBe(-1);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Yükün tamamı kalktı, kalıp açık\. Sacların bükme açısı: çelik 84,3°, yüksek dayanımlı çelik 78,7°, alüminyum 73,9°\.$/);

  const { width, height } = l;
  const still = await digestPixels(page, 0, 0, width, height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, width, height)).toBe(still);
});
