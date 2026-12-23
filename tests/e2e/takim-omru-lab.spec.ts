import { expect, test, type Page } from './support/test';
import { computeLayout, minuteX, partsY, speedX, stackSquares } from '@/components/sims/toollife/geometry';
import { WAITING } from '@/components/sims/toollife/labels';
import { LEGEND } from '@/components/sims/toollife/renderer';
import { readoutRows, summaryText } from '@/components/sims/toollife/text';
import { toollifeSim, type ToollifeParams } from '@/lib/sim/toollife.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { TAYLOR } from './support/pages/takim-omru-taylor';
import { applyWideText } from './support/wide-text';

/**
 * Takım ömrü görünümünün yalnızca tarayıcıda görülen yanları. Şeridin bölümleri, aşınma üçgeninin yönü, yığının ölçeği
 * ve bayrağın yeri bütün durumlarda birim testlerindedir (`tests/unit/toollife-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const at = (speed: number, change: number): ToollifeParams => ({ speed, change });
const [OPEN, END] = [at(250, 4), at(500, 4)];
const rowsOf = (state: ToollifeParams) => readoutRows(toollifeSim.solve({ ...state }), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page) => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, TAYLOR);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    // Gösteri sonu, açılış, en uzun ömür, en yüksek ve en kısa yığın
    for (const state of [END, OPEN, at(100, 10), at(380, 1), at(500, 10)]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await slider(page, TAYLOR, 0).fill(String(state.speed));
      await slider(page, TAYLOR, 1).fill(String(state.change));
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`T = ${rows[0]}`, `t_d = ${state.change} dk`, rows[3], rows[4]]));
      const { texts } = await recordedFrame(page);
      const { width, height } = await layoutOf(page);
      const found: string[] = [];
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) {
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) found.push(`"${a.text}" ile "${b.text}"`);
        }
        if (a.left < -0.5 || a.right > width + 0.5 || a.top < -0.5 || a.bottom > height + 0.5) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: biri fareyle, biri klavyeyle; tablo ve ekran okuyucu özeti iki kaydırıcıyı da izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, TAYLOR);
  const [speed, change] = [slider(page, TAYLOR, 0), slider(page, TAYLOR, 1)];
  await expect.poll(() => tableOf(page)).toEqual(rowsOf(END));

  /** Kaydırıcının tutamacını fareyle `to` değerinin yerine sürükler. */
  const drag = async (index: 0 | 1, to: number) => {
    const target = slider(page, TAYLOR, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // Fareyle: uç değişimi uzar, hız tepenin yanına iner.
  await drag(1, 8);
  await expect(change).toHaveValue('8');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(0, 225);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Klavyeyle: en yüksek hız, en kısa uç değişimi.
  await speed.focus();
  await page.keyboard.press('End');
  await expect(speed).toHaveValue('500');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await change.focus();
  await page.keyboard.press('Home');
  await expect(change).toHaveValue('1');
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: ToollifeParams) => {
    await expect(status).toHaveText(summaryText(state, toollifeSim.solve({ ...state }), false));
    expect(await tableOf(page)).toEqual(rowsOf(state));
  };
  await says(at(500, 1));
  await page.keyboard.press('ArrowRight');
  await says(at(500, 2));
  await speed.focus();
  await page.keyboard.press('ArrowLeft');
  await says(at(490, 2));
});

test('kilitli kapıda parça, eğri ve değer yok; kapıdan sonra gösteri sonu durağan karedir: şeridin çoğu kırmızı, yığın yarım; "Sıfırla" açılışı geri getirir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(TAYLOR.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['T = 16,0 dk', 't_d = 4 dk', '48,0 dk', '12,0 dk', '0', '15', '30', '45', '60 dk', ...WAITING]);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(page.locator('[data-sim-toolbar] p')).toHaveText('Hızı oynat: saatin ne kadarı kırmızıya gidiyor, kaç parça çıkıyor?');
  await expect(canvas(page)).toHaveAttribute('aria-label', /Çıkan parça ve eğri tahminden sonra çizilir\.$/);

  const l = await layoutOf(page);
  const names = ['--c-elevation', '--bad', '--c-dynamic', '--text', '--c-mark', '--muted'] as const;
  const colors = await page.evaluate((ids) => ids.map((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim()), names);
  const palette = colors.map((hex) => hex.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)));
  /** Tuvalin modelin verdiği noktasındaki renk: temadaki adı, saydamsa "soluk", boşsa '' */
  const colorAt = async (x: number, y: number): Promise<string> => {
    const [pixel] = await readPixels(page, x, y, 1, 1);
    const name = names[palette.findIndex((color) => Math.hypot(...color.map((channel, i) => channel - pixel![i]!)) < 24)];
    return name === undefined || pixel![3] < 60 ? '' : pixel![3] > 240 ? name : `${name} soluk`;
  };
  const [top, foot] = [l.strip.y + 2, l.total.y + l.total.h - 2];
  const stripAt = (minutes: readonly number[]) => Promise.all(minutes.map((minute) => colorAt(minuteX(l, minute), top)));
  const totalAt = (minutes: readonly number[]) => Promise.all(minutes.map((minute) => colorAt(minuteX(l, minute), foot)));
  const [first, last] = [stackSquares(l, 100)[0]!, stackSquares(l, 100)[99]!];
  const squareAt = ({ x, y, w, h }: typeof first) => colorAt(x + w / 2, y + h / 2);
  // Açılışın şeridi: 16 dakika kesme, 4 dakika uç değişimi; toplamda 48 ve 12.
  const opening = async () => {
    const pale = '--c-elevation soluk';
    expect(await stripAt([2, 18, 22, 38, 42, 58])).toEqual([pale, '--bad', pale, '--bad', pale, '--bad']);
    expect(await totalAt([1, 47, 49, 59])).toEqual(['--c-elevation', '--c-elevation', '--bad', '--bad']);
    // Aşınma üçgeni sağa doğru yükselir: aynı yükseklikte bölümün başı soluk, sonu dolu yeşildir.
    const half = l.strip.y + l.strip.h / 2;
    expect([await colorAt(minuteX(l, 3), half), await colorAt(minuteX(l, 13), half)]).toEqual([pale, '--c-elevation']);
  };
  await opening();
  expect([await squareAt(first), await squareAt(last), await colorAt(speedX(l, 250), partsY(l, 100))]).toEqual(['', '', '']);

  await predictOn(page, TAYLOR);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, TAYLOR)).toHaveValue('500');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['T = 1,0 dk', '12,0 dk', '48,0 dk', '50,0', '269 m/dk']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  const minutes = Array.from({ length: 12 }, (_, i) => 5 * i + 3);
  expect(await stripAt(minutes)).toEqual(minutes.map(() => '--bad'));
  expect(await totalAt([1, 11, 13, 59])).toEqual(['--c-elevation', '--c-elevation', '--bad', '--bad']);
  // Yığının yüzüncü karesi yok; nokta 500 m/dk'da, 50 parçada; bayrak 269 m/dk'da, eğrinin üstünde ve sağa bakar.
  expect([await squareAt(first), await squareAt(last), await colorAt(speedX(l, 500), partsY(l, 50))]).toEqual(['--c-dynamic', '', '--c-dynamic']);
  const peak = [speedX(l, 268.64), partsY(l, 100.74)] as const;
  expect([await colorAt(peak[0] + 4, peak[1] - 15), await colorAt(peak[0] - 4, peak[1] - 15)]).toEqual(['--c-mark', '']);
  const key = await page
    .locator('.legend[data-sim-key] li')
    .evaluateAll((items) => items.map((item) => [item.textContent ?? '', getComputedStyle(item.querySelector('.swatch')!).backgroundColor]));
  expect(key.map(([text, color]) => [squash(text!), color])).toEqual(LEGEND.map(({ text }, i) => [squash(text), `rgb(${palette[i]!.join(', ')})`]));
  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);

  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, TAYLOR)).toHaveValue('250');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['T = 16,0 dk', '100,0']));
  await opening();
  expect([await squareAt(last), await colorAt(speedX(l, 250), partsY(l, 100))]).toEqual(['--c-dynamic', '--c-dynamic']);
});
