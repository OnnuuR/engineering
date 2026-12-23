import { expect, test, type Page } from './support/test';
import { computeLayout, sceneOf, type Run } from '@/components/sims/workenergy/geometry';
import { LEGEND, forceLine, readoutHeads, readoutRows, summaryText } from '@/components/sims/workenergy/text';
import { workenergySim, type WorkParams } from '@/lib/sim/workenergy.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { WORKENERGY } from './support/pages/is-enerji-ilkesi';
import { applyWideText } from './support/wide-text';

/**
 * Frenleyen iki arabanın görünümünün yalnızca tarayıcıda görülen yanları. Rampaların paralelliği, çubukların boyu,
 * çentikler ve yazıların bütün ızgarada çakışmaması birim testlerindedir (`tests/unit/workenergy-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
/** Tablo, satır satır: [üstteki, alttaki] */
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr').evaluateAll((rows) => rows.map((row) => [...row.querySelectorAll('td')].map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim())));
const rowsOf = (state: WorkParams) => readoutRows(workenergySim.solve({ ...state }), false).map((row) => [squash(row.upper), squash(row.lower)]);
const END: WorkParams = { x: 12.3, v: 70, mu: 0.8 };
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
/** Fikstürdeki sırayla: yol, geliş sürati, sürtünme katsayısı */
const [ROAD, SPEED, GRIP] = [0, 1, 2];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, WORKENERGY);
  // Gösteri sonu, en uzun rampa engelde ve en sonda, engele varmadan duran araba.
  const states: Array<[WorkParams, string]> = [
    [END, 'engelde 49 km/h'],
    [{ x: 24.6, v: 90, mu: 0.4 }, 'engelde 75 km/h'],
    [{ x: 80, v: 90, mu: 0.4 }, 'engelde 75 km/h'],
    [{ x: 12.3, v: 35, mu: 0.8 }, 'varmadan durdu'],
  ];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const [state, note] of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      for (const [i, value] of [[ROAD, state.x], [SPEED, state.v], [GRIP, state.mu]] as const) await slider(page, WORKENERGY, i).fill(String(value));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      await expect(page.locator('.readout thead th'), where).toHaveText(['Büyüklük', ...readoutHeads(workenergySim.solve({ ...state }))]);
      const [speeds, , energies] = (await tableOf(page)) as [string[], string[], string[]];
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([...speeds, ...energies, '50 ile gelen', `${state.v} ile gelen`, note, 'engel']));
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
  await openGateAfterDemoOf(page, WORKENERGY);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, WORKENERGY, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag(ROAD, 21);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(SPEED, 32.5);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan. PageUp ve PageDown aralığın onda birini atlar.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, WORKENERGY);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, WORKENERGY)).toHaveValue('0');
  const press = async (index: number, key: string, times: number) => {
    await slider(page, WORKENERGY, index).focus();
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  await press(ROAD, 'PageUp', 2);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await press(ROAD, 'ArrowRight', 21);
  await expect(slider(page, WORKENERGY)).toHaveValue('18.1');
  await expect(taskState(page, 0)).toHaveText('✓');
  await press(SPEED, 'PageDown', 6);
  await expect(slider(page, WORKENERGY, SPEED)).toHaveValue('34');
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: WorkParams) => expect(status).toHaveText(summaryText(workenergySim.solve({ ...state }), false));
  await says({ ...END, x: 18.1, v: 34 });
  await slider(page, WORKENERGY, GRIP).fill('0.4');
  await says({ x: 18.1, v: 34, mu: 0.4 });
  await expect(page.locator('.readout p')).toHaveText(forceLine(workenergySim.solve({ mu: 0.4 })));
  await slider(page, WORKENERGY, ROAD).fill('5');
  await says({ x: 5, v: 34, mu: 0.4 });
});

test('kilitli kapıda enerji ve değer yok; kapıdan sonra gösteri sonu durağan karedir: üstteki durdu, alttaki engelden 49 km/h ile geçer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(WORKENERGY.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  await expect.poll(() => drawn(page)).toEqual(['50 ile gelen', '70 ile gelen', 'engel', 'fren', '20', '40', '60', '80 m']);
  const probe = (name: string) => page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name);
  const [orange, grey, white, red] = [await probe('--c-dynamic'), await probe('--c-loss'), await probe('--text'), await probe('--bad')];
  const rgb = (hex: string) => hex.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)) as [number, number, number];
  /** Tuvalin bir dikdörtgenindeki turuncu (enerji) piksel sayısı */
  const energy = async (left: number, top: number, width: number, height: number) => {
    const color = rgb(orange);
    return (await readPixels(page, left, top, width, height)).filter((p) => p[3] > 200 && Math.hypot(p[0] - color[0], p[1] - color[1], p[2] - color[2]) < 30).length;
  };
  expect(await energy(0, 0, size.width, size.height)).toBe(0);
  expect((await tableOf(page)).flat()).toEqual(Array.from({ length: 12 }, () => '—'));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Enerji çubukları ve değerler tahminden sonra çizilir\.$/);
  await expect(page.locator('[data-sim-toolbar] p')).toHaveText('Yolu (x) artır: iki araba aynı noktalardan geçer.');

  await predictOn(page, WORKENERGY);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, WORKENERGY)).toHaveValue('12.3');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['durdu', '0 kJ', '49 km/h', '111 kJ', 'engelde 49 km/h']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  await expect(page.locator('.readout thead th')).toHaveText(['Büyüklük', 'Üstteki: 50 ile gelen', 'Alttaki: 70 ile gelen']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Üstteki çizgiden 12,3\sm ötede durdu, alttaki çizgiden 12,3\sm ötede 49\skm\/h ile gidiyor\./);
  // Ön tamponun yerindeki dolu çubuk, kalan enerjidir: duran arabada yok, alttakinde modelin verdiği boyda. Yalnızca o
  // sütun okunur (ortasından engelin kesik çizgisi geçer, iki piksel solu); turuncu yazılar sayılsaydı sonuç yazı
  // tipine bağlı olurdu.
  const scene = sceneOf(computeLayout(size.width, size.height), END);
  const barOf = ({ band, now }: Run) => energy(Math.round(now.x) - 2, Math.round(band.base - now.full), 1, Math.round(now.full));
  expect(scene.lower.now.left).toBeGreaterThan(30);
  expect(await barOf(scene.upper)).toBeLessThanOrEqual(3);
  expect(Math.abs((await barOf(scene.lower)) - scene.lower.now.left)).toBeLessThanOrEqual(3);

  // Sayılar lejantın renkleriyle yazılır: sürat beyaz, enerji turuncu, engel kırmızı.
  const { texts } = await recordedFrame(page);
  const colorOf = (text: string) => texts.find((item) => squash(item.text) === text)?.color;
  expect(['durdu', '49 km/h', 'engelde 49 km/h'].map(colorOf)).toEqual([white, white, white]);
  expect(['0 kJ', '111 kJ'].map(colorOf)).toEqual([orange, orange]);
  expect(colorOf('engel')).toBe(red);
  const key = await page
    .locator('.legend[data-sim-key] li:has(.swatch)')
    .evaluateAll((items) => items.map((item) => [item.textContent ?? '', getComputedStyle(item.querySelector('.swatch')!).backgroundColor] as const));
  expect(key.map(([text, color]) => [squash(text), color])).toEqual(LEGEND.map(({ text }, i) => [squash(text), `rgb(${rgb([orange, grey, white, red][i]!).join(', ')})`]));

  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
