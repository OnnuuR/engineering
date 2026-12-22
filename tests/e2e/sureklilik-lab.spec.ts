import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/continuity/geometry';
import { LEGEND } from '@/components/sims/continuity/renderer';
import { formatById } from '@/lib/sim/display';
import { continuitySim, type ContinuityParams } from '@/lib/sim/continuity.sim';
import { canvas, digestPixels, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { openGateAfterDemoOf, openGateOf, slider } from './support/concepts';
import { SUREKLILIK } from './support/pages/sureklilik-denklemi';
import { applyWideText } from './support/wide-text';

/**
 * Süreklilik görünümünün yalnızca tarayıcıda görülen üç yanı. Çizimin saf modülden gelen
 * gerçekleri (dilimlerin alanı ve boyu, okların oranı, yazıların sahte ölçümle yerleşimi, mavinin
 * yokluğu) birim testindedir (`tests/unit/continuity-renderer.test.ts`); burada gerçek yazı tipiyle
 * yazılar, tutamacın laboratuvarla bağı ve durağan karenin kendisi sınanır.
 */

/** Tutamacın görünen çemberinin yarıçapı [px] (`shared/DragHandle.svelte`, bkz. `hidrostatik-labels.spec.ts`). */
const GRIP_RADIUS = 13;

const areaSlider = (page: Page) => slider(page, SUREKLILIK, 0);
const flowSlider = (page: Page) => slider(page, SUREKLILIK, 1);

const valueIn = (state: ContinuityParams, id: string): string => formatById(continuitySim, continuitySim.solve({ ...state }), id);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Simülasyonu öğrencinin kontrolleriyle duruma getirir. */
async function setState(page: Page, state: ContinuityParams): Promise<void> {
  await flowSlider(page).fill(String(state.q));
  await areaSlider(page).fill(String(state.a2));
}

type Rect = Pick<Frame['texts'][number], 'left' | 'right' | 'top' | 'bottom'>;

async function gripOf(page: Page): Promise<Rect> {
  const centre = await page.locator('.handle').evaluate((el) => {
    const stage = (el.closest('.stage') as HTMLElement).querySelector('canvas') as HTMLCanvasElement;
    const a = el.getBoundingClientRect();
    const b = stage.getBoundingClientRect();
    return { x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top };
  });
  return { left: centre.x - GRIP_RADIUS, right: centre.x + GRIP_RADIUS, top: centre.y - GRIP_RADIUS, bottom: centre.y + GRIP_RADIUS };
}

const overlap = (a: Rect, b: Rect, slack: number) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;

/**
 * Uç durumlar: en büyük ve en küçük debi, en dar ve en geniş orta bölüm; gösterinin vardığı durum da.
 * Yazıların en uzun olduğu durum en büyük debi ile en dar orta bölümdür (8,00 m/s, 4,00 L/s). Sonuncusu
 * tam sayı olmayan bir A₂'dir: tuval yazıları başka (ör. yuvarlanmış) bir A₂'den hesaplansa A₂ ve v₂
 * tablodakinden ayrılır.
 */
const STATES: ReadonlyArray<ContinuityParams> = [
  { q: 4, a2: 5 },
  { q: 0.5, a2: 40 },
  { q: 2, a2: 5 },
  { q: 1.5, a2: 7.5 },
];

/** Tablonun satırları (A, v, Q) ve sütunları (giriş, orta bölüm, çıkış) sırasıyla büyüklük kimlikleri. */
const GRID = [
  ['a1', 'a2', 'a3'],
  ['v1', 'v2', 'v3'],
  ['q1', 'q2', 'q3'],
] as const;
const UNIT_TEXT = /cm²|m\/s|L\/s/;

/**
 * Tuvaldeki kesit yazıları, tablonun düzeninde: satır yukarıdan aşağı (A, v, Q), sütun tuvalin
 * üçte birlik dilimine göre (her kesitin yazısı kendi kesit çizgisinin üstünde ortalanır).
 */
function canvasGrid(frame: Frame): string[][] {
  const grid: string[][] = [[], [], []];
  const labels = frame.texts.filter((item) => UNIT_TEXT.test(item.text));
  for (const column of [0, 1, 2]) {
    const inColumn = labels
      .filter((item) => Math.min(2, Math.floor(((item.left + item.right) / 2 / frame.width) * 3)) === column)
      .sort((a, b) => a.top - b.top);
    inColumn.forEach((item, row) => grid[row] && (grid[row][column] = item.text));
  }
  return grid;
}

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: kesit yazıları çakışmaz, taşmaz, tutamaca binmez; dokuz değer tablodakidir', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, SUREKLILIK);
  const rows = page.locator('.readout tbody tr');

  // Chromium tuval öğesinin harf ve sözcük aralığını tuvale çizilen yazıya da uygular (WCAG 1.4.12).
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await setState(page, state);
      const values = GRID.map((row) => row.map((id) => valueIn(state, id)));
      // Kare güncel: üç kesitin dokuz yazısı, modelin bu durumda yazdığı metinle biter.
      await expect
        .poll(
          async () => {
            const grid = canvasGrid(await recordedFrame(page));
            return values.every((row, r) => row.every((value, c) => squash(grid[r]?.[c] ?? '').endsWith(squash(value))));
          },
          { message: where },
        )
        .toBe(true);
      const frame = await recordedFrame(page);
      const height = await canvas(page).evaluate((el) => el.clientHeight);
      const grip = await gripOf(page);
      const found: string[] = [];
      frame.texts.forEach((a, i) => {
        for (const b of frame.texts.slice(i + 1)) if (overlap(a, b, 0.5)) found.push(`"${a.text}" ile "${b.text}"`);
        if (overlap(a, grip, 1)) found.push(`"${a.text}" tutamacın altında`);
        if (a.left < -0.5 || a.right > frame.width + 0.5 || a.top < -0.5 || a.bottom > height + 0.5) found.push(`"${a.text}" tuvalden taşıyor`);
        if (a.squeezed) found.push(`"${a.text}" sıkıştırılmış`);
      });
      expect(found, where).toEqual([]);
      // Tuvaldeki dokuz yazı (A, v ve Q, her kesitte), tablonun aynı hücresinde görünen metinle biter
      // (ekran okuyucu eki hariç); tablo da modelin bu durumdaki değerlerini yazar.
      const shown = await rows.evaluateAll((trs) =>
        trs.map((tr) =>
          Array.from(tr.querySelectorAll('td')).map((cell) =>
            Array.from(cell.childNodes)
              .filter((node) => !(node instanceof Element && node.classList.contains('sr-only')))
              .map((node) => node.textContent ?? '')
              .join(''),
          ),
        ),
      );
      expect(shown.map((row) => row.map(squash)), where).toEqual(values.map((row) => row.map(squash)));
      const drawn = canvasGrid(frame);
      expect(
        shown.map((row, r) => row.map((cell, c) => squash(drawn[r]?.[c] ?? '').endsWith(squash(cell)))),
        `${where}: ${JSON.stringify(drawn)}`,
      ).toEqual(GRID.map((row) => row.map(() => true)));
      // Tablo kutusuna sığar: "Çıkış" sütunu kesilmez (bkz. Bernoulli'nin "dört sütun sığar" testi). Geniş
      // metinde kutu kendi içinde kayabilir; sayfa kaymaz.
      if (!spacing) {
        const tableOverflow = await page
          .locator('.readout')
          .first()
          .evaluate((el) => (el.querySelector('table') as HTMLElement).scrollWidth - el.clientWidth);
        expect(tableOverflow, where).toBeLessThanOrEqual(0);
      }
      const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(pageOverflow, where).toBe(0);
    }
  }
});

test('tutamaç: hazır ayardan sonra sürükleme öğrencinin değişikliğidir; değer kaydırıcıya ve tabloya geçer, görev sayılır', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, SUREKLILIK);
  // Hazır ayar durumu "verilmiş" yapar: buradan yalnızca öğrencinin kendi değişikliği görevi tamamlar.
  await page.locator('.controls').getByRole('button', { name: 'Eşit kesitler', exact: true }).click();
  await expect(areaSlider(page)).toHaveValue('20');

  // Fareyle bire bir: orta bölümü 20 cm²'den 10 cm²'ye indiren yol, yerleşimden hesaplanır.
  const box = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const layout = computeLayout(box.width, box.height);
  const path = ((20 - 10) * layout.maxHalf) / 40;
  const handle = page.locator('.handle');
  const before = (await handle.boundingBox())!;
  const x = before.x + before.width / 2;
  const y = before.y + before.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + path, { steps: 6 });
  await page.mouse.up();

  await expect(areaSlider(page)).toHaveValue('10');
  const after = (await handle.boundingBox())!;
  expect(after.y - before.y).toBeCloseTo(path, 0);
  const speed = page.locator('.readout tbody tr').nth(1).locator('td');
  await expect(speed).toHaveText([/^1,00\sm\/s$/, /^2,00\sm\/s$/, /^1,00\sm\/s$/]);
  // `oninteract` çağrılmasaydı durum hazır ayarın kalıntısı sayılır, görev "hedefe kendin ulaş" derdi.
  const task = page.locator('.challenges li').first();
  await expect(task.locator('.state')).toHaveText('✓');
  await expect(task.locator('.given')).toHaveCount(0);
});

test('durağan kare: açıklama çizimin sabitlerindendir; hareket azaltılmışken ve akış duraklatılınca çizim durur, parçacıkların yerini üç hız oku alır', async ({
  page,
}) => {
  await recordCanvas(page);
  const arrowHeads = async () => (await recordedFrame(page)).shapes.filter((shape) => shape.length === 3).length;
  const whole = async () => {
    const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
    return digestPixels(page, 0, 0, width, height);
  };

  // Hareket açık: parçacıklar akar, kare değişir; ok yoktur.
  await openGateOf(page, SUREKLILIK);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(areaSlider(page)).toHaveAttribute('aria-valuetext', SUREKLILIK.demo.valueText, { timeout: 10_000 });
  // Çizimin altındaki açıklama, çizimin kullandığı sabitlerden gelen metindir (dilimin hacmi, ağır çekim).
  const legend = await page.locator('.legend[data-sim-key] li').allTextContents();
  expect(legend.map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const moving = await whole();
  await expect.poll(whole).not.toBe(moving);
  expect(await arrowHeads()).toBe(0);

  // Duraklatılınca kare durur ve üç kesitte ok çizilir.
  await page.getByRole('button', { name: 'Akışı duraklat' }).click();
  await expect.poll(arrowHeads).toBe(3);
  const paused = await whole();
  await page.waitForTimeout(400);
  expect(await whole()).toBe(paused);

  // Hareket azaltılmışken de: aynı durağan kare, duraklatma düğmesi olmadan.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(areaSlider(page)).toHaveValue('5');
  await expect.poll(arrowHeads).toBe(3);
  await expect(page.getByRole('button', { name: 'Akışı duraklat' })).toHaveCount(0);
  const reduced = await whole();
  await page.waitForTimeout(400);
  expect(await whole()).toBe(reduced);
});
