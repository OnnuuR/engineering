import { expect, test, type Page } from './support/test';
import { GRIT, atRise, atX, climbOf, combsOf, computeLayout, type Layout } from '@/components/sims/boundarylayer/geometry';
import { collisions } from '@/components/sims/boundarylayer/labels';
import { readoutRows, sceneState, summaryText } from '@/components/sims/boundarylayer/text';
import { boundarylayerSim, flowOf, type BoundarylayerParams } from '@/lib/sim/boundarylayer.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { SINIR_TABAKA } from './support/pages/sinir-tabaka-ve-akis-ayrilmasi';
import { applyWideText } from './support/wide-text';

/**
 * Sınır tabaka görünümünün yalnızca tarayıcıda görülen yanları. Yerleşimin ve çizimin gerçekleri bütün ızgarada birim
 * testlerindedir (`tests/unit/boundarylayer-view.test.ts`).
 */
const slope = (page: Page) => slider(page, SINIR_TABAKA);
const speed = (page: Page) => slider(page, SINIR_TABAKA, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map((text) => squash(text.text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

/** Gösteri sonu; yokuş yok; iki etiketin en yakın olduğu iki uç; yalnızca laminerin ayrıldığı durum. */
const STATES: ReadonlyArray<BoundarylayerParams> = [{ k: 50, v: 7 }, { k: 0, v: 7 }, { k: 60, v: 7 }, { k: 60, v: 4 }, { k: 14, v: 5.5 }];

test('sınır tabaka 320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, oklara ve tepeye binmez; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, SINIR_TABAKA);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await slope(page).fill(String(state.k));
      await speed(page).fill(String(state.v));
      const q = boundarylayerSim.solve({ ...state });
      const cells = readoutRows(q, false).flatMap((row) => row.values.map(squash));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(cells);
      await canvas(page).scrollIntoViewIfNeeded();
      const [lam, turb, climbLam, climbTurb, , , rise] = cells;
      const said = [
        ...(state.k === 0 ? ['kalınlık 7 mm', 'kalınlık 27 mm', 'yok'] : [`en çok ${rise}`]),
        ...(q.lamSeparates ? [`ayrılma ${lam}`, climbLam!] : []),
        ...(q.turbSeparates ? [`ayrılma ${turb}`, climbTurb!] : []),
      ];
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(said));
      const size = await sizeOf(page);
      const l = computeLayout(size.width, size.height);
      const { texts } = await recordedFrame(page);
      expect(collisions(l, sceneState(state, q, false, l.compact), texts.map((text) => ({ id: `"${text.text}"`, box: text }))), where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('sınır tabaka: iki görev gösteri sonundan tamamlanır, yokuş fareyle, hız klavyeyle; ekran okuyucu özeti izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, SINIR_TABAKA);
  await expect.poll(async () => tableOf(page)).toEqual(['0,25 m', '≈ 0,56 m', '6,8 Pa', '≈ 14 Pa', '%12', '≈ %28', '22,1 Pa', '467.000']);
  // Sütunlar kendi tabakasının adını taşır; tuvalin adı kapı açılınca kilitli metinden çıkar.
  expect((await page.locator('.readout thead th').allTextContents()).map(squash)).toEqual(['Büyüklük', 'Laminer', 'Türbülanslı']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Laminer tabaka 0,25\sm sonra ayrılıyor.*oklar geriye bakar/);

  // Yokuş yatışınca türbülanslı ayrılma noktası levhanın sonundan çıkar, laminerinki kalır.
  await slope(page).scrollIntoViewIfNeeded();
  const box = (await slope(page).boundingBox())!;
  const at = (value: number) => box.x + 8 + (value / 60) * (box.width - 16);
  const y = box.y + box.height / 2;
  await page.mouse.move(at(50), y);
  await page.mouse.down();
  await page.mouse.move(at(21), y, { steps: 6 });
  await page.mouse.up();
  expect(Math.abs(Number(await slope(page).inputValue()) - 21)).toBeLessThanOrEqual(2);
  await expect.poll(async () => (await tableOf(page))[1]).toBe('yok');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // Yavaş hava tepeyi alçaltır; akış yine ayrılır.
  await slope(page).fill('50');
  await speed(page).focus();
  await page.keyboard.press('Home');
  await expect(speed(page)).toHaveValue('4');
  await expect.poll(async () => tableOf(page)).toEqual(['0,25 m', '≈ 0,53 m', '2,2 Pa', '≈ 4 Pa', '%12', '≈ %27', '7,2 Pa', '267.000']);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await slope(page).focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
  await expect(slope(page)).toHaveValue('44');
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toHaveText(summaryText(boundarylayerSim.solve({ k: 44, v: 4 }), false));
});

test('sınır tabaka: kilitli kapıda yokuş ve geri akış yok; gösteri sonu durağan bir karedir, renkler lejanttakidir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(SINIR_TABAKA.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect
    .poll(() => drawn(page))
    .toEqual(['Laminer', 'kalınlık 7 mm', 'Türbülanslı', 'kalınlık 27 mm', 'Basınç artışı', 'yok', '10 Pa', '20 Pa', '0', '0,2', '0,4', '0,6', '0,8', '1 m']);
  expect(await tableOf(page)).toEqual(['—', '—', '—', '—', '—', '—', '0,0 Pa', '467.000']);
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /ayrıl|geri|yapışık/);
  const { width, height } = await sizeOf(page);
  const l: Layout = computeLayout(width, height);
  const flow = flowOf({ k: 50, v: 7 });
  const colorOf = async (name: string): Promise<number[]> =>
    (await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.slice(0, 3).map(Number);
  /** (x, y) çevresindeki dikdörtgende lejant rengindeki piksel sayısı */
  const count = async (x: number, y: number, color: readonly number[], w = 4, h = 4) =>
    (await readPixels(page, Math.round(x - w / 2), Math.round(y - h / 2), w, h)).filter((pixel) => pixel[3]! > 240 && color.every((part, i) => Math.abs(part - pixel[i]!) < 24)).length;
  const lower = combsOf(l, 'turbulent', flow);
  /** Okun gövdesinin ya da ucunun ortası: ucu ileri bakan sağda, geri bakan solda */
  const middle = ({ from, length }: (typeof lower)[number]['teeth'][number]) => [from[0] + length * 0.5, from[1]] as const;
  const [laminarDot, turbulentDot] = [climbOf(l, 'laminar', flow)!, climbOf(l, 'turbulent', flow)!];
  const upper = combsOf(l, 'laminar', flow);
  const paint = async () => ({
    speed: await count(...middle(lower[0]!.teeth[0]!), await colorOf('speed')),
    backLaminar: await count(...middle(upper[2]!.teeth[0]!), await colorOf('back')),
    backTurbulent: await count(...middle(lower[4]!.teeth[0]!), await colorOf('back')),
    dots: Math.min(await count(...laminarDot, await colorOf('mark')), await count(...turbulentDot, await colorOf('mark'))),
    grit: await count(atX(l, GRIT / 2), l.strips.turbulent.plate - 2.5, await colorOf('grit'), Math.round(GRIT * l.metre), 5),
  });
  // Kilitliyken hız okları ve zımpara vardır; geri bakan ok ve tepedeki noktalar yoktur.
  const before = await paint();
  expect([before.backLaminar, before.backTurbulent, before.dots]).toEqual([0, 0, 0]);
  expect(Math.min(before.speed, before.grit)).toBeGreaterThan(3);

  await predictOn(page, SINIR_TABAKA);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slope(page)).toHaveValue('50');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['ayrılma 0,25 m', 'ayrılma ≈ 0,56 m', 'en çok 22,1 Pa', '6,8 Pa', '≈ 14 Pa']));
  for (const [name, pixels] of Object.entries(await paint())) expect(pixels, name).toBeGreaterThan(3);
  // Tepenin eğrisi levhanın sonunda 22,05 Pa'dadır.
  const blue = (await readPixels(page, Math.round(atX(l, 0.98)) - 1, Math.round(atRise(l, 0.6 * 49 * (1 - 0.51 ** 2))) - 3, 3, 6)).filter(([r, , b]) => b! > 200 && b! > r! + 60);
  expect(blue.length).toBeGreaterThan(3);
  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
});
