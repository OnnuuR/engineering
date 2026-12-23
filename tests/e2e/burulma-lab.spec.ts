import { computeLayout } from '@/components/sims/torsion/geometry';
import { LEGEND, stageLabel } from '@/components/sims/torsion/text';
import { torsionSim, type TorsionParams } from '@/lib/sim/torsion.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { BURULMA } from './support/pages/burulma';
import { expect, test, type Page } from './support/test';
import { applyWideText } from './support/wide-text';

/**
 * Burulan mil görünümünün yalnızca tarayıcıda görülen yanları. Okların ve boya çizgisinin yönü, halkaların payı, ölçek
 * ve yazıların bütün oranlarda çakışmaması birim testlerindedir (`tests/unit/torsion-view.test.ts`); burada gerçek yazı
 * tipiyle yazılar ve tablo, iki görev fareyle ve klavyeyle, kilitli kapı ile gösteri sonunun durağan karesi sınanır.
 * Tablo ve tuvaldeki sayılar elle yazılmıştır.
 */
const ratio = (page: Page) => slider(page, BURULMA);
const torque = (page: Page) => slider(page, BURULMA, 1);
const diameter = (page: Page) => page.getByRole('slider', { name: /^Dış çap/ });
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
/** Tablonun hücreleri, satır satır: bu mil ve aynı çapta dolu mil */
const cells = (page: Page) =>
  page.locator('.readout tbody tr').evaluateAll((rows) => rows.map((row) => [...row.querySelectorAll('td')].map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()).join(' | ')));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, BURULMA);
  // [k, T, d] → tablo ve tuvalde aranan yazılar
  const states: Array<[[string, string, string], string[], RegExp[]]> = [
    [['0.5', '600', '40'], ['50,9 MPa | 47,7 MPa', '1,82° | 1,71°', '23,6 cm⁴ | 25,1 cm⁴', '7,40 kg | 9,86 kg'], [/^kütle (?:payı )?%25$/, /^tork (?:payı )?%6,3$/, /^kalan kütle %75(?: \(7,40 kg\))?$/, /^en büyük (?:kayma gerilmesi|gerilme) %107(?: \(50,9 MPa\))?$/, /^φ = 1,82°$/]],
    [['0.8', '1000', '70'], ['25,1 MPa | 14,8 MPa', '0,51° | 0,30°', '139,2 cm⁴ | 235,7 cm⁴', '10,88 kg | 30,21 kg'], [/^kütle (?:payı )?%64$/, /^tork (?:payı )?%41$/, /^kalan kütle %36(?: \(10,88 kg\))?$/, /^en büyük (?:kayma gerilmesi|gerilme) %169(?: \(25,1 MPa\))?$/, /^T = 1000 N·m$/]],
    [['0', '1000', '40'], ['79,6 MPa | 79,6 MPa', '2,85° | 2,85°', '25,1 cm⁴ | 25,1 cm⁴', '9,86 kg | 9,86 kg'], [/^(?:göbek yerinde|dolu mil)$/, /^kalan kütle %100(?: \(9,86 kg\))?$/, /^en büyük (?:kayma gerilmesi|gerilme) %100(?: \(79,6 MPa\))?$/, /^φ = 2,85°$/]],
    [['0.35', '0', '55'], ['0,0 MPa | 0,0 MPa', '0,00° | 0,00°', '88,5 cm⁴ | 89,8 cm⁴', '16,37 kg | 18,65 kg'], [/^kütle (?:payı )?%12$/, /^tork (?:payı )?%1,5$/, /^en büyük (?:kayma gerilmesi|gerilme) 0,0 MPa$/, /^T = 0 N·m$/]],
  ];
  for (const wide of [false, true]) {
    if (wide) await applyWideText(page);
    for (const [[k, t, d], table, texts] of states) {
      const where = `${k} ${t} ${d}${wide ? ', geniş aralık' : ''}`;
      await ratio(page).fill(k);
      await torque(page).fill(t);
      await diameter(page).fill(d);
      await expect.poll(() => cells(page), { message: where }).toEqual(table);
      await canvas(page).scrollIntoViewIfNeeded();
      for (const text of texts) await expect.poll(async () => (await drawn(page)).some((entry) => text.test(entry)), { message: `${where}: ${text}` }).toBe(true);
      const { texts: boxes, width } = await recordedFrame(page);
      const found: string[] = [];
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1)) {
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) found.push(`"${a.text}" ile "${b.text}"`);
        }
        if (a.left < -0.5 || a.right > width + 0.5) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan tamamlanır: tork ve çap klavyeyle, oran fareyle; ekran okuyucu özeti her kontrolü izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, BURULMA);
  // Görev 1: 1000 N·m'de 40 mm'lik delikli mil 84,9 MPa'dır; çap iki adım büyüyünce 43,5 MPa.
  await torque(page).focus();
  await page.keyboard.press('End');
  await expect.poll(async () => (await cells(page))[0]).toBe('84,9 MPa | 79,6 MPa');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await diameter(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await cells(page))[0]).toBe('59,6 MPa | 55,9 MPa');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await cells(page))[0]).toBe('43,5 MPa | 40,7 MPa');
  await expect(taskState(page, 0)).toHaveText('✓');

  // Görev 2: tork 600'e iner, 50 mm'lik mil 11,56 kg'dır; deliğin oranı fareyle 0,75'e sürüklenir.
  await torque(page).focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
  await expect(torque(page)).toHaveValue('600');
  await expect.poll(async () => (await cells(page))[3]).toBe('11,56 kg | 15,41 kg');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await ratio(page).scrollIntoViewIfNeeded();
  const box = (await ratio(page).boundingBox())!;
  const at = (k: number) => box.x + 8 + (k / 0.8) * (box.width - 16);
  await page.mouse.move(at(0.5), box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(at(0.75), box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(ratio(page)).toHaveValue('0.75');
  await expect.poll(() => cells(page)).toEqual(['35,8 MPa | 24,4 MPa', '1,02° | 0,70°', '41,9 cm⁴ | 61,4 cm⁴', '6,74 kg | 15,41 kg']);
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: TorsionParams) => expect(status).toHaveText(stageLabel(torsionSim.solve({ ...state }), false));
  await says({ k: 0.75, torque: 600, d: 50 });
  await diameter(page).fill('60');
  await says({ k: 0.75, torque: 600, d: 60 });
  await torque(page).fill('250');
  await says({ k: 0.75, torque: 250, d: 60 });
});

test('kilitli kapıda delik, göbek, ok, çubuk ve sayı yok; gösteri sonu durağan karedir, renkleri ve yönleri açıklama listesindeki gibidir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(BURULMA.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['kesit, Ø40 mm', 'T = 600 N·m', '1 m boyunda']);
  expect(await cells(page)).toEqual(['— | —', '— | —', '— | —', '— | —']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Gerilme, göbek ve çubuklar tahminden sonra çizilir\.$/);
  const { width, height } = await sizeOf(page);

  type Color = [number, number, number];
  /** Açıklama listesindeki anahtarın rengi; halkaların anahtarında dıştaki halkanınki (sonuncu) */
  const keyColor = (name: string) =>
    page.locator(`.legend .swatch--${name}`).evaluate((el) => {
      const { backgroundColor, backgroundImage } = getComputedStyle(el);
      return (backgroundImage === 'none' ? backgroundColor : backgroundImage.match(/rgba?\([^)]+\)/g)!.at(-1)!).match(/[\d.]+/g)!.slice(0, 3).map(Number) as [number, number, number];
    });
  /** Dikdörtgende bu renge çok yakın piksellerin sayısı */
  const count = async ([r, g, b]: Color, left: number, top: number, w: number, h: number) =>
    (await readPixels(page, left, top, w, h)).filter((p) => p[3] > 200 && Math.hypot(p[0] - r, p[1] - g, p[2] - b) < 24).length;
  const [shear, twist, mass, ring] = [await keyColor('shear'), await keyColor('twist'), await keyColor('mass'), await keyColor('rings')];
  // Kilitliyken ne turuncu (gerilme) ne de dıştaki halkanın mavisi (tork payı) vardır.
  expect([await count(shear, 0, 0, width, height), await count(ring, 0, 0, width, height)]).toEqual([0, 0]);

  await predictOn(page, BURULMA);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(ratio(page)).toHaveValue(BURULMA.demo.value);
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['kütle payı %25', 'tork payı %6,3', 'φ = 1,82°', 'kalan kütle %75 (7,40 kg)']));
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));

  const l = computeLayout(width, height);
  const [cx, cy] = l.section;
  const R = 0.02 * l.metre;
  // Delik telefonda 40 pikselden geniştir; ortası boş, çevresi dıştaki halkanın rengindedir.
  expect(R).toBeGreaterThan(40);
  expect(await count([12, 19, 36], cx - R / 4, cy - R / 4, R / 2, R / 2)).toBeGreaterThan(300);
  expect(await count(ring, cx + 0.55 * R, cy - 0.7 * R, 6, 6)).toBeGreaterThan(20);
  // Tepedeki ok sola, dipteki sağa uzanır: tork kesite dışarıdan bakınca saat yönünün tersinedir.
  const band = (side: 1 | -1, y: number) => count(shear, side > 0 ? cx + 8 : cx - 18, y - 2, 10, 4);
  expect([(await band(-1, cy - R)) > 8, await band(1, cy - R), await band(-1, cy + R), (await band(1, cy + R)) > 8]).toEqual([true, 0, 0, true]);
  // Boya çizgisi milin ortasında eksenin altındadır; üstünde pembe yoktur.
  const middle = (l.side.left + l.side.right) / 2;
  expect([(await count(twist, middle - 10, l.side.y + 4, 20, 8)) > 8, await count(twist, middle - 10, l.side.y - 12, 20, 8)]).toEqual([true, 0]);
  // Çubuklar: kütleninki %100 çizgisine varmaz, gerilmeninki geçer.
  const beyond = l.bars.solid + 6;
  const before = l.bars.solid - 12;
  const thick = l.bars.thickness;
  expect([await count(mass, before, l.bars.mass, 6, thick), (await count(mass, l.bars.left + 10, l.bars.mass, 6, thick)) > 30]).toEqual([0, true]);
  expect([(await count(shear, beyond, l.bars.stress, 4, thick)) > 20, await count(shear, beyond + 20, l.bars.stress, 6, thick)]).toEqual([true, 0]);

  const still = await digestPixels(page, 0, 0, width, height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, width, height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur|duraklat/i })).toHaveCount(0);

  // Hareket açıkken hazır ayar deliği kayarak büyütür: kütle çubuğu ara boylardan geçer.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const frames = page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const seen: number[] = [];
        const read = () => {
          const { bars } = (window as unknown as { __frame: { bars: Array<{ left: number; right: number; top: number; bottom: number }> } }).__frame;
          const bar = bars.filter(({ top, bottom }) => bottom - top < 20)[0];
          if (bar) seen.push(Math.round(bar.right - bar.left));
          if (seen.length < 60) requestAnimationFrame(read);
          else resolve(seen);
        };
        requestAnimationFrame(read);
      }),
  );
  await page.getByRole('button', { name: 'İnce cidar', exact: true }).click();
  await expect(ratio(page)).toHaveValue('0.8');
  const widths = new Set(await frames);
  expect(widths.size, 'çubuk kayarak kısalır').toBeGreaterThan(4);
  await expect.poll(async () => (await drawn(page)).find((text) => text.startsWith('kalan kütle'))).toBe('kalan kütle %36 (3,55 kg)');
});
