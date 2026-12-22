import { expect, test, type Page } from './support/test';
import { computeLayout, dpArrowLength, dpArrows, keyShapes, type Layout } from '@/components/sims/walljet/geometry';
import { FLAT_SHORT, FLAT_TEXT } from '@/components/sims/walljet/labels';
import { LEGEND } from '@/components/sims/walljet/renderer';
import { readoutRows, sceneTexts, summaryText } from '@/components/sims/walljet/text';
import { walljetSim, type WallJetParams } from '@/lib/sim/walljet.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Frame, type Rgba } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { EGRI } from './support/pages/egri-akim-cizgileri';
import { applyWideText } from './support/wide-text';

/**
 * Eğri jet görünümünün yalnızca tarayıcıda görülen üç yanı. Yerleşimin saf modülden gelen gerçekleri
 * (yazıların ızgaranın her durumunda dört genişlikte, üç ölçümle çakışmaması; ok boylarının ölçeği; teğet
 * ayrılan jet; kilitliyken ok ve sayı yok) birim testlerindedir (`tests/unit/walljet-view.test.ts`); burada
 * gerçek yazı tipiyle yazılar ve tablo, kaydırıcıların fare ve klavyeyle iki görevi açılıştan ve gösteri
 * sonundan tamamlaması, kilitli kapı ile gösteri sonunun durağan karesi ve telefonda ok boyu sınanır.
 */

const radiusSlider = (page: Page) => slider(page, EGRI, 0);
const speedSlider = (page: Page) => slider(page, EGRI, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solved = (state: WallJetParams) => walljetSim.solve({ ...state });

type Rect = Pick<Frame['texts'][number], 'left' | 'right' | 'top' | 'bottom'>;
const overlap = (a: Rect, b: Rect, slack: number) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;

/** Simülasyonu öğrencinin kontrolleriyle duruma getirir. */
async function setState(page: Page, state: WallJetParams): Promise<void> {
  await speedSlider(page).fill(String(state.v));
  await radiusSlider(page).fill(String(state.r));
}

/** Tuvalin CSS boyutundaki yerleşim: görünümün kullandığı saf işlevle. */
async function layoutOf(page: Page): Promise<Layout> {
  const box = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(box.width, box.height);
}

/** Tablonun dört değeri (ekran okuyucu eki hariç): fark, kuvvet, dönme açısı, t/R. */
const tableOf = (page: Page) =>
  page
    .locator('.readout tbody tr td')
    .evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));

/** Tuval yazısının kimliği (`labels.ts`): metninden. */
function idOf(text: string): string {
  if (text === FLAT_TEXT || text === FLAT_SHORT) return 'flat';
  if (/m\/s$/u.test(text)) return 'v';
  if (/Pa$/u.test(text)) return 'dp';
  if (/mN$/u.test(text)) return 'force';
  return text;
}

/** Görevin satırı ve onay işareti */
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');

/**
 * Uç durumlar: açılış, gösteri sonu, dört köşe (tam ölçek V 30, R 35 dahil), kâğıt hazır ayarı ve görev 1'in
 * sınırındaki ilk tamamlayan durum.
 */
const STATES: ReadonlyArray<WallJetParams> = [
  { v: 25, r: 100 },
  { v: 25, r: 55 },
  { v: 30, r: 35 },
  { v: 10, r: 35 },
  { v: 30, r: 200 },
  { v: 10, r: 200 },
  { v: 10, r: 60 },
  { v: 25, r: 155 },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, jete, levhaya ve oklara binmez; değerler tablodakidir', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, EGRI);

  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await setState(page, state);
      const q = solved(state);
      // Tablo modelin bu durumdaki yazısını taşır; derece işareti sayıya bitişik.
      const rows = readoutRows(q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      // Görünmeyen tuval çizilmez: kayıt okunmadan önce tuval ekrana getirilir.
      await canvas(page).scrollIntoViewIfNeeded();
      const scene = sceneTexts(q);
      const value = (text: string) => squash(text.replace(/^\S+ = /u, ''));
      await expect
        .poll(async () => (await recordedFrame(page)).texts.some((text) => squash(text.text).endsWith(value(scene.dpText))), { message: where })
        .toBe(true);
      const frame = await recordedFrame(page);
      const texts = frame.texts.map((text) => ({ ...text, id: idOf(squash(text.text)) }));
      // Dört yazı, her biri tablonun değeriyle (dar tuvalde geniş aralıkta yalnızca değer: "68 Pa").
      expect(texts.map((text) => text.id).sort(), where).toEqual(['dp', 'flat', 'force', 'v']);
      // Sayı tuval yazısının kendi işlevinden değil tablodan (ve kaydırıcının değerinden) beklenir: tuval
      // yazısı tablodan ayrılırsa burada düşer.
      for (const [id, full, shown] of [
        ['v', scene.vText, `${state.v} m/s`],
        ['dp', scene.dpText, rows[0]!],
        ['force', scene.fText, rows[1]!],
      ] as const) {
        const drawn = squash(texts.find((text) => text.id === id)!.text);
        expect(value(drawn), `${where} ${id}`).toBe(squash(shown));
        expect([squash(full), value(full)], `${where} ${id}`).toContain(drawn);
      }

      const l = await layoutOf(page);
      const shapes = keyShapes(l, { r: state.r, deltaP: q.deltaP as number, force: q.force as number, locked: false });
      const found: string[] = [];
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) if (overlap(a, b, 0.5)) found.push(`"${a.text}" ile "${b.text}"`);
        for (const [name, box] of shapes) if (overlap(a, box, 0.5)) found.push(`"${a.text}" ${name} üstünde`);
        if (a.left < -0.5 || a.right > frame.width + 0.5 || a.top < -0.5 || a.bottom > l.height + 0.5) found.push(`"${a.text}" tuvalden taşıyor`);
        if (a.squeezed) found.push(`"${a.text}" sıkıştırılmış`);
      });
      expect([...new Set(found)], where).toEqual([]);
      if (!spacing) {
        const tableOverflow = await page
          .locator('.readout')
          .first()
          .evaluate((el) => (el.querySelector('table') as HTMLElement).scrollWidth - el.clientWidth);
        expect(tableOverflow, where).toBeLessThanOrEqual(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('kaydırıcılar: iki görev gösteri sonundan da açılıştan da tamamlanır, biri fareyle öbürü klavyeyle; değer tabloya geçer', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const row = (label: string) => page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');
  /** Fareyle kaydırıcının tutamacını, değerin aralıktaki payına denk gelen yere sürükler. */
  const dragTo = async (target: number) => {
    const box = (await radiusSlider(page).boundingBox())!;
    const value = Number(await radiusSlider(page).inputValue());
    const at = (r: number) => box.x + 8 + ((r - 35) / (200 - 35)) * (box.width - 16);
    const y = box.y + box.height / 2;
    await page.mouse.move(at(value), y);
    await page.mouse.down();
    await page.mouse.move(at(target), y, { steps: 8 });
    await page.mouse.up();
  };

  // Gösteri sonu (V 25, R 55): görev 1 fareyle (levhayı düzleştir), görev 2 klavyeyle (en keskin kıvrım).
  await openGateAfterDemoOf(page, EGRI);
  await expect(speedSlider(page)).toHaveValue('25');
  await expect(row('Yüzeyde basınç düşüşü')).toHaveText(/^68\sPa$/);
  await dragTo(180);
  await expect.poll(async () => Number(await radiusSlider(page).inputValue())).toBeGreaterThanOrEqual(155);
  await expect(row('Yüzeyde basınç düşüşü')).toHaveText(/^2[0-4]\sPa$/);
  await expect(taskState(page, 0)).toHaveText('✓');
  await radiusSlider(page).focus();
  await page.keyboard.press('Home');
  await expect(radiusSlider(page)).toHaveValue('35');
  await expect(row('Yüzeyde basınç düşüşü')).toHaveText(/^107\sPa$/);
  await expect(taskState(page, 1)).toHaveText('✓');
  // Değerler durulunca ekran okuyucu özeti yeni durumu söyler: fark ve kuvvet tablonun yazdığıdır.
  const status = page.locator('.view > [role="status"]');
  await expect(status).toHaveText(summaryText(solved({ v: 25, r: 35 })));
  for (const label of ['Yüzeyde basınç düşüşü', 'Levhaya net kuvvet']) {
    expect(await status.textContent()).toContain(await row(label).textContent());
  }
  // Hız da özete geçer: V bir adım düşünce özet yeni farkı ve kuvveti söyler (V'yi yok sayan özet burada düşer).
  await speedSlider(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(speedSlider(page)).toHaveValue('24');
  await expect(row('Yüzeyde basınç düşüşü')).toHaveText(/^99\sPa$/);
  await expect(status).toHaveText(summaryText(solved({ v: 24, r: 35 })));
  for (const label of ['Yüzeyde basınç düşüşü', 'Levhaya net kuvvet']) {
    expect(await status.textContent()).toContain(await row(label).textContent());
  }

  // Açılış (V 25, R 100), ilerlemesi boş yeni bir ziyaretçi: görev 1 klavyeyle, görev 2 fareyle.
  await page.evaluate(() => localStorage.clear());
  await openGateAfterDemoOf(page, EGRI);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await page.locator('.controls').getByRole('button', { name: 'Sıfırla', exact: true }).click();
  await expect(radiusSlider(page)).toHaveValue('100');
  await expect(row('Yüzeyde basınç düşüşü')).toHaveText(/^38\sPa$/);
  await radiusSlider(page).focus();
  await page.keyboard.press('End');
  await expect(radiusSlider(page)).toHaveValue('200');
  await expect(row('Yüzeyde basınç düşüşü')).toHaveText(/^19\sPa$/);
  await expect(taskState(page, 0)).toHaveText('✓');
  await dragTo(40);
  await expect.poll(async () => Number(await radiusSlider(page).inputValue())).toBeLessThanOrEqual(50);
  await expect(row('Yüzeyde basınç düşüşü')).toHaveText(/^(?:7[5-9]|[89]\d|1\d\d)\sPa$/);
  await expect(taskState(page, 1)).toHaveText('✓');
});

test('kilitli kapıda ok ve sayı yok; kapıdan sonra gösteri sonu durağan bir karedir; 390 px telefonda basınç oku en az 60 CSS piksel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(EGRI.url);
  await expect(page.locator('.gate')).not.toHaveClass(/answered/);
  await canvas(page).scrollIntoViewIfNeeded();
  const drawn = async () => (await recordedFrame(page)).texts.map((text) => squash(text.text));
  // Kilitli: yalnızca kapının senaryosundaki hız yazılır; fark, kuvvet ve "fark yok" (kapının cevabı) yok.
  await expect.poll(drawn).toEqual(['V = 25 m/s']);
  expect(await tableOf(page)).toEqual(['—', '—', '23°', '0,05']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Okumalar tahminden sonra görünür\.$/);
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  // Turuncu ok rengi tuvalde hiç yok (çizim de kilidi tanır, yalnızca tablo değil).
  const dynamic = await page.locator('.legend .swatch--dp').evaluate((el) => getComputedStyle(el).backgroundColor);
  const rgb = (dynamic.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  expect(rgb).toHaveLength(3);
  const near = (p: Rgba, limit: number) => p[3] > 200 && Math.hypot(p[0] - rgb[0]!, p[1] - rgb[1]!, p[2] - rgb[2]!) < limit;
  const whole = async () => {
    const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
    return { width, height };
  };
  const size = await whole();
  expect((await readPixels(page, 0, 0, size.width, size.height)).filter((p) => near(p, 30))).toEqual([]);

  // Kapı: hareket azaltılmışken gösteri yarıçapı doğrudan hedefine getirir.
  await predictOn(page, EGRI);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(radiusSlider(page)).toHaveValue('55');
  await expect.poll(drawn).toContain('Δp = 68 Pa');
  expect((await drawn()).sort()).toEqual(['F = 133 mN', 'V = 25 m/s', 'düz: fark yok', 'Δp = 68 Pa'].sort());
  expect(await tableOf(page)).toEqual(['68 Pa', '133 mN', '42°', '0,09']);
  // Çizimin altındaki açıklama, çizimin kullandığı sabitlerden gelen metindir.
  const legend = await page.locator('.legend[data-sim-key] li').allTextContents();
  expect(legend.map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));

  // Kare durağandır: sürekli hareket ve duraklatma düğmesi yok.
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
  await expect(page.getByRole('button', { name: /duraklat/i })).toHaveCount(0);

  // Ana etki (S11, S24): gösteri sonunda basınç oku 390 px'te en az 60 CSS piksel. Çizilen ok, geometrinin
  // verdiği boyda: gövdesinin ortası turuncu, ucunun 6 px ötesi değil.
  const l = await layoutOf(page);
  const q = solved({ v: 25, r: 55 });
  const length = dpArrowLength(l, q.deltaP as number);
  expect(length).toBeGreaterThanOrEqual(60);
  const [arrow] = dpArrows(l, 55, q.deltaP as number);
  const along = (f: number) => [arrow!.x0 + (arrow!.x1 - arrow!.x0) * f, arrow!.y0 + (arrow!.y1 - arrow!.y0) * f] as const;
  const around = async ([x, y]: readonly [number, number]) => readPixels(page, Math.round(x) - 1, Math.round(y) - 1, 3, 3);
  expect((await around(along(0.5))).some((p) => near(p, 40))).toBe(true);
  expect((await around(along(1 + 6 / length))).some((p) => near(p, 40))).toBe(false);
  // Açılışta (R 100) aynı ok 55/100 kadar kısadır: ölçek sabit.
  expect(dpArrowLength(l, solved({ v: 25, r: 100 }).deltaP as number) / length).toBeCloseTo(55 / 100, 6);
});
