import { computeLayout, movingBars, projectOf, type Point } from '@/components/sims/mobility/geometry';
import { LEGEND } from '@/components/sims/mobility/renderer';
import { readoutRows, sceneText, summaryText } from '@/components/sims/mobility/text';
import { poseAt, restPhase, type Chain } from '@/lib/physics/mobility';
import { mobilitySim } from '@/lib/sim/mobility.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Rgba } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { GRUBLER } from './support/pages/serbestlik-derecesi-grubler';
import { expect, test, type Page } from './support/test';
import { applyWideText } from './support/wide-text';

/**
 * Serbestlik görünümünün yalnızca tarayıcıda görülen yanları. İzin biçimi, boncukların sayısı, motorların yeri ve
 * kilit birim testlerindedir (`tests/unit/mobility.test.ts`, `mobility-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const chain = (ring: number, brace = false, parallel = false): Chain => ({ ring, brace, parallel });
const solve = (c: Chain) => mobilitySim.solve({ ...c });
const rowsOf = (c: Chain) => readoutRows(solve(c), false).map((row) => squash(row.value));
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
/** Tuvalin yazıları: başlık (en dar telefonda "İz: …") ve sayımın üç satırı */
const written = (c: Chain, short = false) => {
  const { title, ...tally } = sceneText(solve(c));
  return [short ? title.replace('Kalemin izi', 'İz') : title, ...Object.values(tally)].map(squash);
};
const brace = (page: Page) => page.getByRole('checkbox', { name: 'Ara çubuk tak' });
const parallel = (page: Page) => page.getByRole('checkbox', { name: 'Kolları eşit ve paralel yap' });
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const pause = (page: Page) => page.getByRole('button', { name: 'Hareketi durdur', exact: true });

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, GRUBLER);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const c of [chain(5), chain(5, true), chain(3, true), chain(4, true, true)]) {
      const where = `${JSON.stringify(c)}${spacing ? ', geniş aralık' : ''}`;
      await parallel(page).setChecked(c.parallel);
      await slider(page, GRUBLER).fill(String(c.ring));
      await brace(page).setChecked(c.brace);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rowsOf(c));
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(written(c, true)));
      const { texts, width } = await recordedFrame(page);
      const found: string[] = [];
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) {
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) found.push(`"${a.text}" ile "${b.text}"`);
        }
        if (a.left < -0.5 || a.right > width + 0.5) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      // Motorlar: mekanizmada gerçek serbestlik, sayımda kalan boncuk kadar.
      const { actual, mobility } = solve(c) as { actual: number; mobility: number };
      expect(texts.filter(({ text }) => text === 'M'), where).toHaveLength(actual + Math.max(0, mobility));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
  // Uyarı yalnızca sayımın yanıldığı durumda durur.
  await expect(page.locator('.alerts .alert--warn')).toHaveText(/^Sayım 0 diyor, mekanizma yürüyor/);
  await parallel(page).uncheck();
  await expect(page.locator('.alerts')).toHaveCount(0);
});

test('kalem gezer ve durdurulur; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet her kontrolü izler', async ({ page }) => {
  test.setTimeout(60_000);
  await openGateAfterDemoOf(page, GRUBLER);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  const first = await digest();
  await expect.poll(digest).not.toBe(first);
  await pause(page).click();
  await page.waitForTimeout(100);
  const frozen = await digest();
  await page.waitForTimeout(300);
  expect(await digest()).toBe(frozen);
  await page.getByRole('button', { name: 'Hareketi sürdür', exact: true }).click();
  await expect.poll(digest).not.toBe(frozen);

  // Kaydırıcının sol ucuna tıklanır: üçgen kilitlidir, durduracak hareket kalmaz.
  const box = (await slider(page, GRUBLER).boundingBox())!;
  await page.mouse.click(box.x + 8, box.y + box.height / 2);
  await expect(slider(page, GRUBLER)).toHaveValue('3');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await expect(pause(page)).toHaveCount(0);
  await parallel(page).click();
  await expect(slider(page, GRUBLER)).toHaveValue('4');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await brace(page).click();
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, GRUBLER);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, GRUBLER)).toHaveValue('4');
  const status = page.locator('.view > [role="status"]');
  const says = async (c: Chain) => expect(status).toHaveText(summaryText({ ...c }, solve(c), false));
  await says(chain(4));
  await brace(page).focus();
  await page.keyboard.press('Space');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await says(chain(4, true));
  await parallel(page).focus();
  await page.keyboard.press('Space');
  await expect(taskState(page, 1)).toHaveText('✓');
  await says(chain(4, true, true));
  // Halka değişince kollar eşit ve paralel kalamaz; ara çubuk yerinde durur.
  await slider(page, GRUBLER).focus();
  await page.keyboard.press('ArrowRight');
  await expect(parallel(page)).not.toBeChecked();
  await expect(brace(page)).toBeChecked();
  await says(chain(5, true));
});

test('kilitli kapıda iz, motor ve sayım yok; kapıdan sonra gösteri sonu durağan karedir: leke, iki motor ve lejantın renkleri; ara çubuk çizilir ve izi değiştirir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(GRUBLER.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const l = computeLayout(width, height);
  const isPink = ([r, g, b]: Rgba) => r - g > 25 && b - g > 15;
  /** Mekanizmanın kutusunda pembeye çalan piksellerin payı: kalem tek başına binde birkaçtır */
  const pinkShare = async () => {
    const { x, y, w, h } = l.linkage;
    const pixels = await readPixels(page, x, y, w, h);
    return pixels.filter(isPink).length / pixels.length;
  };
  await expect.poll(() => readPixels(page, 0, 0, width, 1).then((row) => row.length)).toBeGreaterThan(0);
  expect(await drawn(page)).toEqual([]);
  expect(await pinkShare()).toBeLessThan(0.01);
  expect(await tableOf(page)).toEqual(['—', '—', '—', '—', '—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /Dört çubuklu halka\. Kalemin izi ve sayım tahminden sonra görünür\.$/);

  await predictOn(page, GRUBLER);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, GRUBLER)).toHaveValue('5');
  const end = chain(5);
  await expect.poll(() => drawn(page)).toEqual(['M', 'M', 'M', 'M', ...written(end)]);
  expect(await tableOf(page)).toEqual(rowsOf(end));
  // Leke 59,5 cm²'dir: kutunun dörtte birinden çoğu.
  expect(await pinkShare()).toBeGreaterThan(0.25);

  // Çizilen her renk lejanttaki adının rengidir.
  const css = (id: string) =>
    page.evaluate((key) => {
      const probe = document.createElement('i');
      probe.style.color = `var(${key})`;
      document.body.append(probe);
      const { color } = getComputedStyle(probe);
      probe.remove();
      return color;
    }, id);
  const key = await page.locator('.legend[data-sim-key] li').evaluateAll((items) =>
    items.map((item) => {
      const style = getComputedStyle(item.querySelector('.swatch')!);
      return { text: item.textContent ?? '', fill: style.backgroundColor, edge: style.borderTopColor };
    }),
  );
  expect(key.map(({ text }) => squash(text))).toEqual(LEGEND.map(({ text }) => text));
  const colorOf = (text: string) => key.find((item) => squash(item.text) === text)!.fill;
  const pixel = async ([x, y]: Point) => {
    const [r, g, b] = (await readPixels(page, Math.round(x), Math.round(y), 1, 1))[0]!;
    return `rgb(${r}, ${g}, ${b})`;
  };
  const project = projectOf(l);
  /** Çubuğun boyunun onda üçündeki piksel */
  const barPixel = (from: Point, to: Point) => pixel(project([from[0] + (to[0] - from[0]) * 0.3, from[1] + (to[1] - from[1]) * 0.3]));
  const pose = poseAt(end, restPhase(end));
  const names = { input: 'Giriş çubuğu', coupler: 'Biyel', output: 'Çıkış çubuğu', added: 'Eklenen çubuk', ground: 'Gövde' } as const;
  const bars = [...movingBars(pose), { role: 'ground' as const, from: pose.ring[0]!, to: pose.ring.at(-1)! }];
  expect(bars.map(({ role }) => role)).toEqual(['input', 'coupler', 'added', 'output', 'ground']);
  for (const { role, from, to } of bars) expect(await barPixel(from, to), role).toBe(colorOf(names[role]));
  expect(await pixel(project(pose.pen))).toBe(colorOf('Kalem ve izi'));
  const rest = await pixel([l.board.x + l.board.pitch * 10.5, l.board.beads]);
  expect([rest, colorOf('Boncuk: bir hareket'), colorOf('Motor'), key.find(({ text }) => text.includes('Mafsal'))!.edge]).toEqual(new Array(4).fill(await css('--text')));

  const digest = () => digestPixels(page, 0, 0, width, height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);

  // Ara çubuk çizilir ve izi değiştirir: dört çubuğun çizgisi noktaya iner, eşit ve paralel kollarda çember kalır.
  // İzin iki yerine bakılır (giriş 330°'deyken kalem, çemberin en altı); ikisi de bütün çubuklardan 1 cm'den uzaktır.
  const traceAt = async (at: Point) => {
    const [x, y] = project(at);
    return (await readPixels(page, x - 1, y - 1, 3, 3)).some(isPink);
  };
  const show = async (c: Chain) => {
    await slider(page, GRUBLER).fill(String(c.ring));
    await brace(page).setChecked(c.brace);
    await parallel(page).setChecked(c.parallel);
    await canvas(page).scrollIntoViewIfNeeded();
    await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(written(c)));
  };
  const braceColor = (c: Chain) => barPixel(...poseAt(c, restPhase(c)).brace!);
  const { pen: onLine } = poseAt(chain(4), (330 * Math.PI) / 180);
  await show(chain(4));
  expect(await traceAt(onLine)).toBe(true);
  await show(chain(4, true));
  expect(await braceColor(chain(4, true))).toBe(colorOf('Eklenen çubuk'));
  expect(await traceAt(onLine)).toBe(false);
  await show(chain(4, true, true));
  expect(await braceColor(chain(4, true, true))).toBe(colorOf('Eklenen çubuk'));
  expect(await traceAt([3.5, -3])).toBe(true);
});
