import { expect, test, type Page } from './support/test';
import { computeLayout, radiusOf } from '@/components/sims/impact/geometry';
import { LEGEND, lossLine, readoutRows, summaryText } from '@/components/sims/impact/text';
import { impactSim, type ImpactParams } from '@/lib/sim/impact.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { IMPACT } from './support/pages/carpisma';
import { applyWideText } from './support/wide-text';

/**
 * Flaşlı fotoğrafın yalnızca tarayıcıda görülen yanları. Yuvarların yeri, kütle merkezinin kırılmayan çizgisi, açıklığın
 * oranı ve momentum oklarının yönü bütün durumlarda birim testlerindedir (`tests/unit/impact-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
/** Tablo, satır satır: [önce, sonra] */
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr').evaluateAll((rows) => rows.map((row) => [...row.querySelectorAll('td')].map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim())));
const at = (e: number, mA: number, mB: number): ImpactParams => ({ e, mA, mB });
const [OPEN, END] = [at(0, 200, 40), at(0.8, 200, 40)];
const solve = (state: ImpactParams) => impactSim.solve({ ...state });
const rowsOf = (state: ImpactParams) => readoutRows(solve(state), false).map((row) => [squash(row.before), squash(row.after)]);
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
/** Fikstürdeki sırayla: esneklik katsayısı, vuranın ve vurulanın kütlesi */
const [REST, STRIKER, STRUCK] = [0, 1, 2];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, IMPACT);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    // Gösteri sonu, en hızlı vurulan, en geri seken vuran, en uzun geri itiş ve yapışık giden ağır çift
    for (const state of [END, at(1, 400, 20), at(1, 50, 400), at(1, 170, 400), at(0, 400, 400)]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      for (const [i, value] of [[REST, state.e], [STRIKER, state.mA], [STRUCK, state.mB]] as const) await slider(page, IMPACT, i).fill(String(value));
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      const [a, b, gap] = rows as [string[], string[], string[]];
      await canvas(page).scrollIntoViewIfNeeded();
      await expect
        .poll(() => drawn(page), { message: where })
        .toEqual(expect.arrayContaining([`A: ${a[0]}`, `B: ${b[0]}`, `yaklaşma ${gap[0]}`, 'kütle merkezi', `A: ${a[1]}`, `B: ${b[1]}`, `ayrılma ${gap[1]}`, expect.stringMatching(new RegExp(`momentum ${rows[4]![1]}$`))]));
      const { texts, width } = await recordedFrame(page);
      const height = await canvas(page).evaluate((el) => el.clientHeight);
      const found: string[] = [];
      texts.forEach((first, i) => {
        for (const second of texts.slice(i + 1)) {
          if (Math.min(first.right, second.right) - Math.max(first.left, second.left) > 0.5 && Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) > 0.5) found.push(`"${first.text}" ile "${second.text}"`);
        }
        if (first.left < -0.5 || first.right > width + 0.5 || first.top < -0.5 || first.bottom > height + 0.5) found.push(`"${first.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan fareyle ve klavyeyle, açılıştan klavyeyle tamamlanır; tablo ve özet üç kaydırıcıyı da izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, IMPACT);
  await expect.poll(() => tableOf(page)).toEqual(rowsOf(END));

  // Fareyle: vurulanı ağırlaştırmak vuranı geri sektirir.
  const struck = slider(page, IMPACT, STRUCK);
  await struck.scrollIntoViewIfNeeded();
  const [min, max, value, box] = [Number(await struck.getAttribute('min')), Number(await struck.getAttribute('max')), Number(await struck.inputValue()), (await struck.boundingBox())!];
  const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
  await page.mouse.move(x(value), box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x(330), box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(struck).toHaveValue('330');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  // Klavyeyle: aynı kütlelerle yapışma, enerjinin %62,3'ünü alır.
  await slider(page, IMPACT, REST).focus();
  await page.keyboard.press('Home');
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: ImpactParams) => {
    await expect(status).toHaveText(summaryText(solve(state), false));
    expect(await tableOf(page)).toEqual(rowsOf(state));
    await expect(page.locator('.readout p')).toHaveText(lossLine(solve(state), false));
  };
  await says(at(0, 200, 330));
  await page.keyboard.press('ArrowRight');
  await says(at(0.05, 200, 330));
  await slider(page, IMPACT, STRIKER).focus();
  await page.keyboard.press('ArrowLeft');
  await says(at(0.05, 190, 330));
  await slider(page, IMPACT, STRUCK).focus();
  await page.keyboard.press('End');
  await says(at(0.05, 190, 400));

  // Baştan, açılış durumundan: önce kayıp (e = 0), sonra geri sekme.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, IMPACT);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, IMPACT)).toHaveValue('0');
  await slider(page, IMPACT, STRUCK).focus();
  await page.keyboard.press('End');
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await slider(page, IMPACT, REST).focus();
  await page.keyboard.press('End');
  await expect(taskState(page, 0)).toHaveText('✓');
});

test('kilitli kapıda çarpmadan sonrası yok; kapıdan sonra gösteri sonu durağan karedir: iki cisim ayrılmış, kütle merkezinin çizgisi düz; "Sıfırla" onları yapıştırır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(IMPACT.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const flashes = ['−4', '−3', '−2', '−1', '0', '1', '2', '3', '4'];
  await expect.poll(() => drawn(page)).toEqual(['A: 50,0 m/s', 'B: 0,0 m/s', 'yaklaşma 50,0 m/s', 'ms', ...flashes, 'kütle merkezi', 'önce', 'çarpma', 'sonra', 'tahminden sonra çizilir', 'toplam momentum 10,0 kg·m/s', 'önce']);
  expect((await tableOf(page)).flat()).toEqual(Array.from({ length: 12 }, () => '—'));
  // Hücreler [önce, sonra] sırasındadır; sütunların adı da öyle.
  await expect(page.locator('.readout thead th')).toHaveText(['Büyüklük', 'Önce', 'Sonra']);
  await expect(page.locator('.readout p')).toHaveText('Kinetik enerji kaybı tahminden sonra yazılır.');
  await expect(page.locator('[data-sim-toolbar] p')).toHaveText("e'yi oynat: hangi çizgi hiç kıpırdamıyor?");
  await expect(canvas(page)).toHaveAttribute('aria-label', /Çarpmadan sonrası tahminden sonra çizilir\.$/);

  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const l = computeLayout(size.width, size.height);
  const names = ['--c-dynamic', '--c-static', '--c-mark', '--text'] as const;
  const colors = await page.evaluate((ids) => ids.map((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim()), names);
  const palette = colors.map((hex) => hex.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)));
  /** Tuvalin modelin verdiği noktasındaki renk: temadaki adı; boşsa '' */
  const colorAt = async (x: number, y: number): Promise<string> => {
    const [pixel] = await readPixels(page, x, y, 1, 1);
    return pixel![3] < 60 ? '' : (names[palette.findIndex((color) => Math.hypot(...color.map((channel, i) => channel - pixel![i]!)) < 40)] ?? 'başka');
  };
  const [ra, rb] = [radiusOf(l, 200), radiusOf(l, 40)];
  const rowY = (t: number) => l.y0 + t * l.pitch;
  /** Cismin yuvarının içi, satır çizgisinden ve kendi izinden uzak çeyreği; `speed` m/s, `t` ms */
  const bodyA = (t: number, speed: number) => colorAt(l.contact - ra + speed * t * l.perMm - 0.45 * ra, rowY(t) + 0.45 * ra);
  const bodyB = (t: number, speed: number) => colorAt(l.contact + rb + speed * t * l.perMm + 0.45 * rb, rowY(t) - 0.45 * rb);
  /** Kütle merkezi çarpmada iki merkezin arasındadır; sonra da önce de 41,67 m/s ile gider. Satırların arasında okunur. */
  const middle = l.contact + (200 * -ra + 40 * rb) / 240;
  const centre = (t: number) => colorAt(middle + (10 / 0.24) * t * l.perMm, rowY(t));
  const { zero, perUnit, before, afterA, afterB } = l.momentum;
  const arrowAt = (value: number, y: number) => colorAt(zero + value * perUnit, y);
  const [orange, blue, pink] = names;

  const firstHalf = async () => {
    expect([await bodyA(-4, 50), await bodyA(-3, 50), await bodyB(-4, 0), await bodyB(-3, 0)]).toEqual([orange, orange, blue, blue]);
    expect([await centre(-3.5), await centre(-2.5)]).toEqual([pink, pink]);
    expect(await arrowAt(5, before)).toBe(orange);
  };
  await firstHalf();
  // Ne gösteri sonunun ne yapışık gidişin yeri çizilidir.
  expect([await bodyA(4, 35), await bodyB(4, 75), await bodyA(4, 125 / 3), await bodyB(4, 125 / 3), await centre(3.5)]).toEqual(['', '', '', '', '']);
  expect([await arrowAt(3, afterA), await arrowAt(8.5, afterB)]).toEqual(['', '']);

  await predictOn(page, IMPACT);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, IMPACT)).toHaveValue('0.8');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['A: 35,0 m/s', 'B: 75,0 m/s', 'ayrılma 40,0 m/s', 'toplam momentum 10,0 kg·m/s']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Çarpmadan sonra A sağa 35,0\sm\/s ile gidiyor, B sağa 75,0\sm\/s ile gidiyor\. Ortak kütle merkezinin çizgisi çarpmada kırılmıyor: hızı önce de sonra da 41,7\sm\/s\./);
  await firstHalf();
  expect([await bodyA(4, 35), await bodyA(3, 35), await bodyB(4, 75), await bodyB(3, 75)]).toEqual([orange, orange, blue, blue]);
  expect(await bodyB(4, 125 / 3)).not.toBe(blue);
  expect([await centre(2.5), await centre(3.5)]).toEqual([pink, pink]);
  // Uç uca iki ok: vuranınki 7'de biter, vurulanınki oradan 10'a gider.
  expect([await arrowAt(3, afterA), await arrowAt(8.5, afterA), await arrowAt(8.5, afterB), await arrowAt(3, afterB)]).toEqual([orange, '', blue, '']);

  const key = await page
    .locator('.legend[data-sim-key] li:has(.swatch)')
    .evaluateAll((items) => items.map((item) => [item.textContent ?? '', getComputedStyle(item.querySelector('.swatch')!).backgroundColor]));
  expect(key.map(([text, color]) => [squash(text!), color])).toEqual(LEGEND.map(({ text }, i) => [text, `rgb(${palette[i]!.join(', ')})`]));
  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);

  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['A: 41,7 m/s', 'B: 41,7 m/s', 'ayrılma 0,0 m/s']));
  expect(await tableOf(page)).toEqual(rowsOf(OPEN));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Çarpmadan sonra A ile B birlikte sağa 41,7\sm\/s ile gidiyor\./);
  expect([await bodyB(4, 125 / 3), await bodyB(4, 75), await centre(3.5)]).toEqual([blue, '', pink]);
});
