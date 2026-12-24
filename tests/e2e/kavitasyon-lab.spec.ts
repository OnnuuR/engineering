import { expect, test, type Page } from './support/test';
import { computeLayout, headY, heightY } from '@/components/sims/npsh/geometry';
import { LEGEND } from '@/components/sims/npsh/renderer';
import { readoutRows, summaryText } from '@/components/sims/npsh/text';
import { npshSim, type NpshParams } from '@/lib/sim/npsh.sim';
import { symbolText } from '@/lib/symbols';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { NPSH } from './support/pages/kavitasyon-ve-npsh';
import { applyWideText } from './support/wide-text';

/**
 * Emme hattı görünümünün yalnızca tarayıcıda görülen yanları. Ölçek, ayraçlar, kabarcıkların ve çökmenin yeri ve
 * yazıların bütün ızgarada çakışmaması birim testlerindedir (`tests/unit/npsh-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = async (page: Page) => (await page.locator('.readout tbody td').allTextContents()).map(squash);
const solve = (state: NpshParams) => npshSim.solve({ ...state });
const rowsOf = (state: NpshParams) => readoutRows(solve(state), false).map((row) => squash(row.value));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
/** Fikstürdeki sırayla: suyun sıcaklığı, pompanın yüksekliği */
const [WARM, HIGH] = [0, 1];
const set = async (page: Page, { t, z }: NpshParams) => {
  await slider(page, NPSH, WARM).fill(String(t));
  await slider(page, NPSH, HIGH).fill(String(z));
};

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, NPSH);
  // Gösteri sonu, en dar pay, sıfıra yakın eldeki NPSH, en yukarıdaki ve en alçaktaki pompa.
  const states: NpshParams[] = [{ t: 90, z: 4 }, { t: 60, z: 4 }, { t: 82, z: 4 }, { t: 20, z: 8 }, { t: 95, z: -4 }];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await set(page, state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      const [, , height, , available, required, , verdict] = await tableOf(page);
      await canvas(page).scrollIntoViewIfNeeded();
      // Su pompaya ulaşıyorsa iki NPSH de yazılır; ulaşmıyorsa yerine kaynadığı yer yazılır.
      const numbers = [`${state.t} °C`, height!, ...(verdict === 'Su pompaya varmadan kaynıyor' ? ['burada kaynar'] : [available!, required!])];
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
  await openGateAfterDemoOf(page, NPSH);
  /** Kaydırıcıyı fareyle hedefin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const control = slider(page, NPSH, index);
    await control.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await control.getAttribute('min')), Number(await control.getAttribute('max')), Number(await control.inputValue()), (await control.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // 90 °C'de pompayı su yüzeyinin altına indirmek yeter; yüzeyin düzeyi yetmez.
  await drag(HIGH, 0);
  await expect(slider(page, NPSH, HIGH)).toHaveValue('0');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(HIGH, -2);
  await expect(taskState(page, 0)).toHaveText('✓');
  await drag(WARM, 15);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(HIGH, 7.5);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan. Ok tuşu pompayı yarım metre, suyu bir derece oynatır.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, NPSH);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, NPSH)).toHaveValue('20');
  await slider(page, NPSH, HIGH).focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(slider(page, NPSH, HIGH)).toHaveValue('6.5');
  await expect(taskState(page, 1)).toHaveText('✓');
  await slider(page, NPSH, WARM).focus();
  await page.keyboard.press('End');
  await slider(page, NPSH, HIGH).focus();
  await page.keyboard.press('Home');
  await expect(taskState(page, 0)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = (state: NpshParams) => expect(status).toHaveText(summaryText(state, solve(state), false));
  await says({ t: 95, z: -4 });
  await slider(page, NPSH, HIGH).fill('2');
  await says({ t: 95, z: 2 });
  await slider(page, NPSH, WARM).fill('70');
  await says({ t: 70, z: 2 });
});

test('kilitli kapıda buhar basıncı düzeyi, NPSH ve durum yok; gösteri sonu durağan karedir: düzey pompa girişini aşmış, pompa susuz kalmıştır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(NPSH.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['20 °C', 'z 4,0 m', 'depo', 'giriş', 'çark gözü', expect.stringMatching(/boru/), 'basma', 'hava 10,33 m su', '0: mutlak vakum']);
  expect(new Set(await tableOf(page))).toEqual(new Set(['—']));
  await expect(canvas(page)).toHaveAttribute('aria-label', /pompa su yüzeyinin 4,0\sm üstünde\. Buhar basıncı düzeyi ve NPSH tahminden sonra çizilir\.$/);

  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const l = computeLayout(size.width, size.height);
  type Rgb = [number, number, number];
  const colorAt = async (x: number, y: number) => (await readPixels(page, x - 0.5, y - 0.5, 1, 1))[0]!.slice(0, 3) as Rgb;
  const css = async (name: string) =>
    (await page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name)).replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)) as Rgb;
  const near = (a: readonly number[], b: readonly number[], slack = 40) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) < slack;
  /** Buhar basıncı şeridinde kırmızı, mavinin altındaki zeminde mavi baskındır. */
  const reddish = ([r, , b]: Rgb) => r > b - 12;
  const red = await css('--bad');
  /** Deponun altında, 5 m basınç yükünün yeri: 20 °C'de düzeyin üstünde, 90 °C'de altındadır. */
  const band = () => colorAt(l.x.tank + 6, headY(l, 5));
  /** Pompanın gövdesinde, çarkın ucu ile gövde arası */
  const casing = () => colorAt(l.x.eye, heightY(l, 4) + 0.93 * l.section.pump);
  expect(reddish(await band())).toBe(false);
  const wet = await casing();
  expect(wet[2] - wet[0]).toBeGreaterThan(60);

  await predictOn(page, NPSH);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, NPSH)).toHaveValue('90');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['90 °C', 'su boruda', 'kaynıyor', 'buhar 7,15 m', 'burada kaynar', 'pompaya', 'buhar gelir']));
  expect((await drawn(page)).join(' ')).not.toMatch(/NPSH|çöker/);
  expect(await tableOf(page)).toEqual(rowsOf({ t: 90, z: 4 }));
  expect(reddish(await band())).toBe(true);
  // Düzeyin çizgisi 70 182 Pa'nın su sütunundadır, girişteki 5,33 m'nin üstünde.
  expect(near(await colorAt(l.width - 12, headY(l, 70182 / 9810)), red)).toBe(true);
  const dry = await casing();
  expect(dry[2] - dry[0]).toBeLessThan(30);
  await expect(canvas(page)).toHaveAttribute('aria-label', /pompaya varmadan buhar basıncı düzeyine \(7,15\sm\) iniyor\. Su orada kaynıyor, pompaya buhar geliyor\.$/);
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);

  // Lejantın renkleri çizimdekilerdir: çizginin, düzeyin, iki NPSH'nin ve çökmenin adı kendi rengiyle yazılır.
  await page.locator('.controls').getByRole('button', { name: 'Pompa çok yukarıda', exact: true }).click();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['çöker', 'pay −2,10 m']));
  const { texts } = await recordedFrame(page);
  const inkOf = (name: string) => `rgb(${texts.find((item) => item.text.startsWith(name))!.color.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)).join(', ')})`;
  const key = await page
    .locator('.legend[data-sim-key] li')
    .evaluateAll((items) => items.map((item) => [item.textContent ?? '', getComputedStyle(item.querySelector('.swatch')!).backgroundColor] as const));
  expect(key.map(([text]) => squash(text))).toEqual(LEGEND.map(({ text }) => squash(symbolText(text))));
  const colors = Object.fromEntries(LEGEND.map(({ swatch }, i) => [swatch, key[i]![1]]));
  expect(['hava', 'buhar', 'NPSH_a', 'NPSH_r', 'çöker'].map(inkOf)).toEqual([colors.line, colors.vapor, colors.npsha, colors.npshr, colors.burst]);
  expect(new Set(['line', 'vapor', 'npsha', 'npshr', 'burst'].map((id) => colors[id])).size).toBe(5);
});
