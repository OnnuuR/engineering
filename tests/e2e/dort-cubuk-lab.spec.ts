import { expect, test, type Page } from './support/test';
import { restMotion } from '@/components/sims/fourbar/geometry';
import { LEGEND } from '@/components/sims/fourbar/renderer';
import { readoutRows, summaryText } from '@/components/sims/fourbar/text';
import { poseAt, type Linkage } from '@/lib/physics/fourbar';
import { fourbarSim } from '@/lib/sim/fourbar.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openAdvanced, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { FOURBAR } from './support/pages/dort-cubuk-mekanizmasi';
import { applyWideText } from './support/wide-text';

/**
 * Mekanizma görünümünün yalnızca tarayıcıda görülen yanları. Yolların biçimi, terazinin eğimi, aktarma açısının
 * yayı ve kilit birim testlerindedir (`tests/unit/fourbar.test.ts`, `fourbar-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const END: Linkage = { a: 3, b: 6, c: 3, d: 7 };
const rowsOf = (state: Linkage) => readoutRows(fourbarSim.solve({ ...state }), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
/** Durağan karenin açı yazısı: biyel ile çıkış çubuğunun doğrultuları arasındaki dar açı, uçların yerinden */
const angleText = (link: Linkage): string => {
  const { A, B } = poseAt(link, restMotion(link));
  const along = (A[0] - B[0]) * (link.d - B[0]) - (A[1] - B[1]) * B[1];
  return `aktarma açısı ${Math.round((Math.acos(Math.abs(along) / (link.b * link.c)) * 180) / Math.PI)}°`;
};
/** Fikstürdeki sırayla: çıkış, giriş, sabit */
const OUTPUT = 0;
const INPUT = 1;
const GROUND = 2;

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, FOURBAR);
  // Aşağıdaki üçüncü durumda biyel ile çıkış arasındaki açı 111°'dir: yazı onu değil dar açıyı söyler.
  expect(angleText({ ...END, a: 7.6, c: 7.6, d: 7.6 })).toBe('aktarma açısı 69°');
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of [END, { ...END, a: 6, c: 7, d: 3 }, { ...END, a: 7.6, c: 7.6, d: 7.6 }, { ...END, c: 4 }]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      for (const [i, value] of [[OUTPUT, state.c], [INPUT, state.a], [GROUND, state.d]] as const) await slider(page, FOURBAR, i).fill(String(value));
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(['giriş', 'çıkış', rows[0], rows[4], rows[5], angleText(state)]));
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

test('mekanizma hareket eder ve durdurulur; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet her kontrolü izler', async ({ page }) => {
  test.setTimeout(60_000);
  await openGateAfterDemoOf(page, FOURBAR);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  const first = await digest();
  await expect.poll(digest).not.toBe(first);
  await page.getByRole('button', { name: 'Hareketi durdur' }).click();
  await page.waitForTimeout(100);
  const frozen = await digest();
  await page.waitForTimeout(300);
  expect(await digest()).toBe(frozen);
  await expect(page.getByRole('button', { name: 'Hareketi sürdür', exact: true })).toBeVisible();

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, FOURBAR, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(INPUT, 5.4);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(INPUT, 2);
  await drag(OUTPUT, 5);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, FOURBAR);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, FOURBAR)).toHaveValue('5');
  const press = async (index: number, key: string, times: number) => {
    await slider(page, FOURBAR, index).focus();
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  await press(INPUT, 'ArrowLeft', 2);
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await press(OUTPUT, 'ArrowLeft', 10);
  await press(INPUT, 'ArrowRight', 8);
  await expect(taskState(page, 0)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: Linkage) => expect(status).toHaveText(summaryText(fourbarSim.solve({ ...state }), false));
  await says({ ...END, a: 4.2 });
  await slider(page, FOURBAR, GROUND).fill('6.4');
  await says({ ...END, a: 4.2, d: 6.4 });
  await openAdvanced(page);
  await page.locator('.controls').getByRole('slider', { name: /Biyel/ }).fill('7');
  await says({ a: 4.2, b: 7, c: 3, d: 6.4 });
});

test('kilitli kapıda sınır, açı ve değer yok; kapıdan sonra gösteri sonu durağan karedir: sınırlı yay ve sola yatan terazi', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(FOURBAR.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  await expect.poll(() => drawn(page)).toEqual(['giriş', 'çıkış']);
  const probe = async (name: string) =>
    (await page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name)).replace('#', '').match(/../g)!.map((hex) => Number.parseInt(hex, 16)) as [number, number, number];
  const [blue, orange, green, grey] = [await probe('--c-static'), await probe('--c-dynamic'), await probe('--c-elevation'), await probe('--c-loss')];
  const near = (p: ArrayLike<number>, color: readonly number[]) => p[3]! > 200 && Math.hypot(p[0]! - color[0]!, p[1]! - color[1]!, p[2]! - color[2]!) < 30;
  /** Terazinin sağ kolundaki biyelin (turuncu) ve sol uçtaki girişin (mavi) orta yüksekliği: tuvalin alt yarısı */
  const heights = async () => {
    const top = Math.round(size.height * 0.62);
    const pixels = await readPixels(page, 0, top, size.width, size.height - top);
    return [blue, orange].map((color) => {
      const rows = pixels.flatMap((p, i) => (near(p, color) ? [Math.floor(i / (pixels.length / (size.height - top)))] : []));
      expect(rows.length).toBeGreaterThan(40);
      return rows.reduce((sum, y) => sum + y, 0) / rows.length;
    }) as [number, number];
  };
  const [lockedLeft, lockedRight] = await heights();
  expect(Math.abs(lockedLeft - lockedRight)).toBeLessThan(1.5);
  expect(await tableOf(page)).toEqual(['—', '—', '—', '—', '—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Hareket ve değerler tahminden sonra görünür\.$/);
  // Çizimdeki giriş kendiliğinden geri döner: bunun hangi motorla olduğunu çizimin yanındaki ipucu söyler.
  await expect(page.locator('[data-sim-toolbar] p')).toHaveText('Boyları değiştir. Salınan girişi, sınırda yön değiştiren bir motor sürer.');

  await predictOn(page, FOURBAR);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, FOURBAR)).toHaveValue('3');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['Üçlü sarkaç', '10,0 cm', '9,0 cm', '>']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  const [left, right] = await heights();
  expect(left - right).toBeGreaterThan(15);
  const key = await page
    .locator('.legend[data-sim-key] li')
    .evaluateAll((items) => items.map((item) => ({ text: item.textContent ?? '', color: getComputedStyle(item.querySelector('.swatch')!).backgroundColor })));
  expect(key.map(({ text }) => squash(text))).toEqual(LEGEND.map(({ text }) => squash(text)));
  // Biyel ile sabit çubuğun adı çizimde yazmaz: onları yalnızca lejantın rengi tanıtır.
  const named = [['Giriş çubuğu (motor)', blue], ['Biyel', orange], ['Çıkış çubuğu', green], ['Sabit çubuk', grey]] as const;
  expect(key.slice(0, 4).map(({ text, color }) => [squash(text), color])).toEqual(named.map(([text, color]) => [text, `rgb(${color.join(', ')})`]));
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
