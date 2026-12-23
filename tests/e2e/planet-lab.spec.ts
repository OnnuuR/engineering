import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/planetary/geometry';
import { LEGEND } from '@/components/sims/planetary/renderer';
import { ratioCell, ratioLine, readoutRows, summaryText } from '@/components/sims/planetary/text';
import { planetarySim, type PlanetaryParams } from '@/lib/sim/planetary.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { PLANETARY, hold } from './support/pages/planet-disli-sistemleri';
import { applyWideText } from './support/wide-text';

/**
 * Planet takımı görünümünün yalnızca tarayıcıda görülen yanları. Dişlerin birbirine geçmesi, oklar, yaylar, izler ve
 * yazıların bütün ızgarada çakışmaması birim testlerindedir (`tests/unit/planetary-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
/** Tablo, satır satır; son satır çevrim oranıdır. */
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr').evaluateAll((rows) => rows.map((row) => [...row.querySelectorAll('td')].map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim())));
const solve = (state: PlanetaryParams) => planetarySim.solve({ ...state });
const rowsOf = (state: PlanetaryParams) => [...readoutRows(solve(state), false).map((row) => [...row.cells]), [ratioCell(solve(state), false)]];
const END: PlanetaryParams = { held: 'sun', turns: 1, zs: 30 };
const NAMES = { ring: 'Çember', arm: 'Kol', sun: 'Güneş' } as const;
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
/** Fikstürdeki sırayla: girişin turu, güneşin diş sayısı */
const [TURNS, TEETH] = [0, 1];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, PLANETARY);
  // Gösteri sonu, en uzun sayılar (−12,00 ve 16,00) ve en küçük güneş.
  const states: PlanetaryParams[] = [END, { held: 'arm', turns: 4, zs: 54 }, { held: 'sun', turns: 4, zs: 54 }, { held: 'ring', turns: 3.7, zs: 18 }];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await hold(page, NAMES[state.held]);
      await slider(page, PLANETARY, TEETH).fill(String(state.zs));
      await slider(page, PLANETARY, TURNS).fill(String(state.turns));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(state));
      const table = await tableOf(page);
      const [sun, planet, ring, arm] = table as [string[], string[], string[], string[]];
      await canvas(page).scrollIntoViewIfNeeded();
      const counters = [...[sun, arm, ring, planet].map((cells) => `${cells[2]} tur`), `kolla ${planet[0]}`, `kola göre ${planet[1]}`, `çevrim oranı i = ${table[4]![0]}`];
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(counters));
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
  await openGateAfterDemoOf(page, PLANETARY);
  const teeth = slider(page, PLANETARY, TEETH);
  /** Fareyle güneşin diş sayısını hedefin yerine sürükler. */
  const drag = async (to: number) => {
    await teeth.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await teeth.getAttribute('min')), Number(await teeth.getAttribute('max')), Number(await teeth.inputValue()), (await teeth.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  const press = (member: string) => page.locator('.controls .segment').filter({ hasText: member }).click();
  await press('Çember');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(21.5);
  await expect(taskState(page, 0)).toHaveText('✓');
  await press('Kol');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(50.5);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan. Ok tuşları radyo düğmelerini gezer, kaydırıcıyı ikişer diş oynatır.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, PLANETARY);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, PLANETARY)).toHaveValue('0');
  const radio = (name: string) => page.locator('.controls').getByRole('radio', { name, exact: true });
  await radio('Güneş').focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(radio('Çember')).toBeChecked();
  await teeth.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await expect(teeth).toHaveValue('24');
  await expect(taskState(page, 0)).toHaveText('✓');
  await radio('Çember').focus();
  await page.keyboard.press('ArrowRight');
  await expect(radio('Kol')).toBeChecked();
  await teeth.focus();
  await page.keyboard.press('End');
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: PlanetaryParams) => {
    await expect(status).toHaveText(summaryText(state, solve(state), false));
    await expect(page.locator('.readout p')).toHaveText(ratioLine(state, solve(state), false));
  };
  await says({ held: 'arm', turns: 0, zs: 54 });
  await slider(page, PLANETARY, TURNS).fill('2.5');
  await says({ held: 'arm', turns: 2.5, zs: 54 });
  await teeth.fill('36');
  await says({ held: 'arm', turns: 2.5, zs: 36 });
  await hold(page, 'Çember');
  await says({ held: 'ring', turns: 2.5, zs: 36 });
});

test('kilitli kapıda iz, yay ve sayı yok; gösteri sonu durağan karedir: ok izlerde aşağı, yukarı, aşağı bakar ve iki yay iki parçayı gösterir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(PLANETARY.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['güneş', 'tutulu', 'kol', 'çember', 'planet']);
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const { cx, cy, scale } = computeLayout(size.width, size.height).gear;
  /** Merkezden modül cinsinden uzaklıktaki noktanın rengi: x sağa, y yukarı */
  const colorAt = async (x: number, y: number) => (await readPixels(page, cx + x * scale - 0.5, cy - y * scale - 0.5, 1, 1))[0]!.slice(0, 3) as [number, number, number];
  const css = async (name: string) =>
    (await page.evaluate((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim(), name)).replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)) as [number, number, number];
  const near = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) < 45;
  const [green, pink, white] = [await css('--c-elevation'), await css('--c-mark'), await css('--text')];
  // Çarkların yarıçapı 15, yörüngenin 30 modül. Yörünge çaprazda izlerin arasından geçer; pembe yay planetin solunda.
  const diagonal = -30 * Math.SQRT1_2;
  const orbit = () => colorAt(diagonal, diagonal);
  const halo = () => colorAt(-0.8 * 15, 30);
  /** Okun başı, gövdesinden geniştir: eksenin 3 modül sağında yalnızca başın olduğu yanda mürekkep vardır. */
  const headSide = async (x: number, y: number) => {
    const [up, down] = [(await colorAt(x + 3, y + 0.3 * 15))[0], (await colorAt(x + 3, y - 0.3 * 15))[0]];
    return Math.abs(up - down) < 40 ? 'yok' : up > down ? 'yukarı' : 'aşağı';
  };
  const ghosts = async () => [await headSide(-30, 0), await headSide(0, -30), await headSide(30, 0)];
  expect(near(await orbit(), green)).toBe(false);
  expect(near(await halo(), pink)).toBe(false);
  expect(await ghosts()).toEqual(['yok', 'yok', 'yok']);
  expect(await headSide(0, 30)).toBe('yukarı');
  expect((await tableOf(page)).flat()).toEqual(Array.from({ length: 13 }, () => '—'));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Güneş tutulu\. İzler ve turlar tahminden sonra çizilir\.$/);

  await predictOn(page, PLANETARY);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, PLANETARY)).toHaveValue('1');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['1,33 tur', '2,00 tur', 'kolla 1,00', 'kola göre 1,00', 'çevrim oranı i = 0,75']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  expect(near(await orbit(), green)).toBe(true);
  expect(near(await halo(), pink)).toBe(true);
  expect(await ghosts()).toEqual(['aşağı', 'yukarı', 'aşağı']);
  expect(await headSide(0, 30)).toBe('yukarı');
  await expect(canvas(page)).toHaveAttribute('aria-label', /planet saat yönünün tersine 2,00\stur döndü\. .* Soluk izlerde ok solda aşağı, altta yukarı, sağda aşağı bakıyor\.$/);

  // Lejantın renkleri çizimdekilerdir: adlar ve toplamın iki parçası aynı renkle yazılır.
  const { texts } = await recordedFrame(page);
  const inkOf = (text: string) => {
    const color = texts.find((item) => squash(item.text) === text)!.color;
    return color.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16));
  };
  const key = await page
    .locator('.legend[data-sim-key] li')
    .evaluateAll((items) => items.map((item) => [item.textContent ?? '', getComputedStyle(item.querySelector('.swatch')!).backgroundColor] as const));
  expect(key.map(([text]) => squash(text))).toEqual(LEGEND.map(({ text }) => squash(text)));
  const inks = ['2,00 tur', 'kolla 1,00', 'kola göre 1,00', 'güneş', 'planet', 'çember'].map((text) => `rgb(${inkOf(text).join(', ')})`);
  expect(inks[0]).toBe(`rgb(${white.join(', ')})`);
  expect(key.slice(0, 6).map(([, color]) => color)).toEqual(inks);

  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
});
