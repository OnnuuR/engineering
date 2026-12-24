import { LEGEND } from '@/components/sims/couple/text';
import { expect, test, type Page } from './support/test';
import { predictOn, slider } from './support/concepts';
import { MOMENT, pairToggle } from './support/pages/moment-ve-kuvvet-cifti';
import { applyWideText } from './support/wide-text';

/**
 * Moment ve kuvvet çifti görünümünün yalnızca tarayıcıda görülen yanları. Şeritlerin alanı, yönler ve yazıların bütün
 * ızgarada çakışmaması birim testlerindedir (`couple-view.test.ts`); burada gerçek yazı tipiyle yazılar ve tablo, çizilen
 * okların, yayların ve şeritlerin yönü, iki görev fareyle ve klavyeyle, kilitli kapı ile gösteri sonunun durağan karesi
 * sınanır. Beklenen sayılar ve yönler elle yazılmıştır.
 */
/** Çizimin kendisi; tutamacın simgesi de bir SVG'dir ama daha içeridedir. */
const svg = (page: Page) => page.locator('[data-sim-stage] > svg');
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const boltSlider = (page: Page) => slider(page, MOMENT, 0);
const armSlider = (page: Page) => slider(page, MOMENT, 1);
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
/** Tablonun hücreleri: satır satır kuvvet, kol ve moment (yalnızca görünen metin) */
const cells = (page: Page) =>
  page.locator('.readout tbody tr').evaluateAll((rows) =>
    rows.map((row) =>
      [...row.querySelectorAll('td')].map((cell) => [...cell.childNodes].filter((node) => !(node instanceof Element && node.classList.contains('sr-only'))).map((node) => node.textContent).join('').replace(/\s+/g, ' ').trim()),
    ),
  );
const texts = async (page: Page) =>
  Object.fromEntries(await svg(page).locator('[data-label]').evaluateAll((nodes) => nodes.map((node) => [node.getAttribute('data-label')!, node.textContent!.replace(/\s+/g, ' ').trim()])));
type Shape = { left: number; width: number; height: number; sign: string | null };
/** Çizimdeki şeritler ve toplam çubuğu [px] */
const shapes = async (page: Page): Promise<Record<string, Shape>> =>
  Object.fromEntries(
    await svg(page).locator('[data-strip]').evaluateAll((nodes) =>
      nodes.map((node) => {
        const [left, width, height] = ['x', 'width', 'height'].map((name) => Number(node.getAttribute(name))) as [number, number, number];
        return [node.getAttribute('data-strip')!, { left, width, height, sign: node.getAttribute('data-sign') }];
      }),
    ),
  );
/** Etki çizgilerinin yeri [px]: sağdaki, varsa soldaki */
const lines = (page: Page) => svg(page).locator('path.line').evaluateAll((nodes) => nodes.map((node) => Number(/^M([\d.]+)/.exec(node.getAttribute('d')!)![1])));

/**
 * Çizilen yönler ve renkler, sırasıyla. İşlevlerin girdisinden değil çizilenden okunur: ok çizginin iki ucundan, yay yolun
 * üstündeki noktalardan ve ok ucundan, şerit dolgusundan. Renk, açıklama listesinde o renkle duran maddenin adıdır.
 */
const ways = (page: Page) =>
  svg(page).evaluate((el) => {
    const key = ['load', 'plus', 'minus', 'reaction'].map((name) => {
      const { backgroundColor, backgroundImage } = getComputedStyle(document.querySelector(`.legend .swatch--${name}`)!);
      return { name, paint: `${backgroundColor} ${backgroundImage}` };
    });
    const tone = (...colors: string[]) => key.filter(({ paint }) => colors.every((color) => paint.includes(color))).map(({ name }) => name).join(' ');
    const read = (node: Element, name: string) => Number(node.getAttribute(name));
    const [right, left] = [...el.querySelectorAll('path.line')].map((node) => Number(/^M([\d.]+)/.exec(node.getAttribute('d')!)![1]));
    const places = Object.entries({ sağ: right, sol: left, cıvata: read(el.querySelector('.socket')!, 'cx') });
    const arrows = [...el.querySelectorAll('g.load > line, g.reaction > line')].map((node) => {
      const place = places.find(([, x]) => x !== undefined && Math.abs(x - read(node, 'x1')) < 0.5)?.[0];
      return `${place} ${read(node, 'y2') < read(node, 'y1') ? 'yukarı' : 'aşağı'} ${tone(getComputedStyle(node).stroke)}`;
    });
    const turns = [...el.querySelectorAll('.turn')].map((node) => {
      const [path, head] = [node.querySelector('path')!, node.querySelector('polygon')!];
      const at = (part: number) => path.getPointAtLength(part * path.getTotalLength());
      const points = Array.from({ length: 9 }, (_, i) => at(i / 8));
      // Ekranda y aşağıdır: yolun çevrelediği işaretli alan saat yönünde artıdır.
      const area = points.reduce((sum, a, i) => sum + a.x * points[(i + 1) % 9]!.y - points[(i + 1) % 9]!.x * a.y, 0);
      const [before, end] = [at(0.97), at(1)];
      const corners = Array.from(head.points);
      const mean = (axis: 'x' | 'y') => corners.reduce((sum, corner) => sum + corner[axis] / corners.length, 0);
      const ahead = (mean('x') - end.x) * (end.x - before.x) + (mean('y') - end.y) * (end.y - before.y) > 0;
      const row = node.classList.contains('reaction') ? 'cıvata' : node.nextElementSibling!.getAttribute('data-label');
      return `${row} ${area > 0 ? '↻' : '↺'}${ahead ? '' : ' ucu ters'} ${tone(getComputedStyle(path).stroke, getComputedStyle(head).fill)}`;
    });
    const strips = [...el.querySelectorAll('[data-strip]')].filter((node) => read(node, 'width') > 0.5).map((node) => {
      const { fill, stroke } = getComputedStyle(node);
      const hatch = fill.startsWith('url') ? document.getElementById(/#([^")]+)/.exec(fill)![1]!)?.querySelector('line') : null;
      return `${node.getAttribute('data-strip')} ${hatch ? 'taralı' : 'düz'} ${tone(stroke, hatch ? getComputedStyle(hatch).stroke : fill)}`;
    });
    return { arrows, turns, strips };
  });

/** Birbirine binen, çizimden taşan, 12 px'ten küçük ya da halesi arkasında durmayan yazılar; satırların dönme yayları da sayılır. */
const textProblems = (page: Page) =>
  svg(page).evaluate((el) => {
    const frame = el.getBoundingClientRect();
    const boxes = [...el.querySelectorAll<SVGGraphicsElement>('[data-label], .turn:not(.reaction)')].map((node) => {
      const b = node.getBoundingClientRect();
      // Satır kutusunun üstündeki ve altındaki boşluk yazı değildir.
      const pad = node.hasAttribute('data-label') ? b.height * 0.2 : 0;
      return { text: node.textContent?.trim() || 'yay', size: parseFloat(getComputedStyle(node).fontSize), left: b.left, right: b.right, top: b.top + pad, bottom: b.bottom - pad };
    });
    const found: string[] = [];
    // Hale, yazıdan önce çizilen kopyasıdır: yazının kendi çizgisi olsaydı alt simgeninki tabanın kenarını örterdi.
    for (const node of el.querySelectorAll('[data-label]')) {
      if (getComputedStyle(node).stroke !== 'none' || !el.querySelector(`use[href="#${node.id}"] ~ [id="${node.id}"]`)) found.push(`${node.textContent}: halesi`);
    }
    boxes.forEach((a, i) => {
      if (a.size < 12) found.push(`${a.text}: ${a.size} px`);
      if (a.left < frame.left || a.right > frame.right || a.top < frame.top || a.bottom > frame.bottom) found.push(`${a.text} taşıyor`);
      for (const b of boxes.slice(i + 1)) {
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) found.push(`${a.text} ile ${b.text}`);
      }
    });
    return found;
  });

/** Kapıyı açar ve gösterinin sonunu bekler (ortak yardımcı tuval arar; burada çizim SVG'dir). */
async function openAfterDemo(page: Page): Promise<void> {
  await page.goto(MOMENT.url);
  await predictOn(page, MOMENT);
  await svg(page).scrollIntoViewIfNeeded();
  await expect(boltSlider(page)).toHaveValue(MOMENT.demo.value);
}

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz ve taşmaz; çizimdeki değerler, alanlar ve yönler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAfterDemo(page);
  // [cıvata, kol, çift mi] → [sağın momenti, solun momenti, toplam] N·m
  const states: Array<[string, string, boolean, string, string, string]> = [
    ['0', '0.4', true, '10', '10', '20'],
    ['0.2', '0.4', true, '0', '20', '20'],
    ['0.6', '0.2', true, '−25', '35', '10'],
    ['-0.6', '0.6', true, '45', '−15', '30'],
    ['0.05', '0.4', true, '7,5', '12,5', '20'],
    ['-0.6', '0.6', false, '45', '—', '45'],
    ['0.6', '0.2', false, '−25', '—', '−25'],
  ];
  for (const wide of [false, true]) {
    if (wide) await applyWideText(page);
    for (const [x, d, pair, right, left, total] of states) {
      const where = `${x} ${d} ${pair}${wide ? ' geniş aralık' : ''}`;
      await pairToggle(page).setChecked(pair);
      await boltSlider(page).fill(x);
      await armSlider(page).fill(d);
      await expect.poll(async () => (await cells(page)).map((row) => row[2]), { message: where }).toEqual([`${right} N·m`, left === '—' ? '—' : `${left} N·m`, `${total} N·m`]);
      // Toplam satırı tablonun toplamıyla biter; her satırın çarpımı tablodaki kol ve momenttir.
      await expect.poll(async () => (await texts(page)).total, { message: where }).toMatch(new RegExp(`= ${total} N·m$`));
      const [first, second] = await cells(page);
      const drawn = await texts(page);
      const row = (cell: string[]) => new RegExp(`^(50 N × ${cell[1]} = )?${cell[2]!.replace('−', '')}$`);
      expect(drawn.right, where).toMatch(row(first!));
      if (pair) expect(drawn.left, where).toMatch(row(second!));
      else expect(drawn.left, where).toMatch(/50 N$/);
      expect(drawn['F-right'], where).toBe('F');
      await expect.poll(() => textProblems(page), { message: where }).toEqual([]);

      // Alanların oranı tablodaki momentlerin oranıdır.
      const value = (text: string) => Math.abs(Number(text.replace(',', '.').replace('−', '-')));
      const area = ({ width, height }: Shape) => width * height;
      const drawing = await shapes(page);
      const unit = area(drawing.total!) / value(total);
      expect(area(drawing.right!), where).toBeCloseTo(unit * value(right), 1);
      if (pair) expect(area(drawing.left!), where).toBeCloseTo(unit * value(left), 1);
      expect(drawing.total!.sign, where).toBe(total.startsWith('−') ? '-1' : '1');

      // Sağdaki ok yukarı, soldaki aşağı bakar; tek kuvvette cıvata levhayı aşağı iter. Eksi momentin yayı saat yönünde
      // döner ve şeridi taralıdır; cıvatanın yayı toplamınkinin tersidir.
      const look = await ways(page);
      const signs = Object.entries({ right, left, total }).filter(([, text]) => !['0', '—'].includes(text)).map(([id, text]) => [id, text.startsWith('−')] as const);
      expect(look.arrows, where).toEqual(['sağ yukarı load', pair ? 'sol aşağı load' : 'cıvata aşağı reaction']);
      expect(look.turns, where).toEqual([`cıvata ${total.startsWith('−') ? '↺' : '↻'} reaction`, ...signs.map(([id, minus]) => `${id} ${minus ? '↻ minus' : '↺ plus'}`)]);
      expect(look.strips.filter((strip) => !strip.startsWith('cancelled')), where).toEqual(signs.map(([id, minus]) => `${id} ${minus ? 'taralı minus' : 'düz plus'}`));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev: cıvatayı fareyle sürüklemek çiftin momentini değiştirmez, kol klavyeyle büyütülür; tek kuvvetin momenti cıvata çizgisine sürüklenince sıfırlanır', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAfterDemo(page);
  const metre = async () => {
    const [right, left] = (await lines(page)) as [number, number];
    return (right - left) / Number(await armSlider(page).inputValue());
  };
  const drag = async (path: number) => {
    const box = (await page.locator('.handle').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + path, y, { steps: 8 });
    await page.mouse.up();
  };
  const scale = await metre();
  await drag(-0.8 * scale);
  await expect(boltSlider(page)).toHaveValue('-0.2');
  // Tutamaç cıvatayla birlikte gider, toplam aynı kalır, görev tamamlanmaz.
  await expect.poll(async () => (await cells(page))[2]).toEqual(['0 N', '', '20 N·m']);
  await expect(taskState(page, 0)).not.toHaveText('✓');

  await armSlider(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await cells(page))[2]![2]).toBe('25 N·m');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await cells(page))[2]![2]).toBe('30 N·m');
  await expect(taskState(page, 0)).toHaveText('✓');

  // Soldaki kuvvet klavyeyle kalkar: cıvata artık bir kuvvet de karşılar, moment yerine bağlanır.
  await pairToggle(page).focus();
  await page.keyboard.press('Space');
  await expect.poll(async () => (await cells(page))[2]).toEqual(['50 N ↑', '', '25 N·m']);
  await expect(svg(page)).toHaveAttribute('aria-label', /Cıvata ayrıca 50\sN'luk kuvveti karşılar\.$/);
  // Görev 2: hazır ayar cıvatayı ortaya alır, son adım öğrencinindir. Sürükleme `oninteract`i çağırmasaydı durum hazır
  // gelmiş sayılır, görev "hedefe kendin ulaş" derdi. Sağdaki çizgi 0,3 m'dedir.
  await page.getByRole('button', { name: 'Tek kuvvet', exact: true }).click();
  await expect.poll(async () => (await cells(page))[2]).toEqual(['50 N ↑', '', '15 N·m']);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(0.3 * scale);
  await expect(boltSlider(page)).toHaveValue('0.3');
  await expect.poll(async () => (await cells(page))[2]).toEqual(['50 N ↑', '', '0 N·m']);
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toContainText('Kuvvetin cıvataya göre momenti sıfır.');
});

test('kilitli kapıda şerit, moment ve tutamaç yok; gösteri sonu durağan bir karedir; cıvata kayarak gezerken toplam çubuğu kıpırdamaz', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(MOMENT.url);
  await expect(svg(page)).toBeAttached();
  expect(await texts(page)).toEqual({ 'F-right': 'F', 'F-left': 'F' });
  await expect(svg(page).locator('[data-strip], .turn')).toHaveCount(0);
  await expect(page.locator('.handle')).toHaveCount(0);
  await expect(svg(page)).toHaveAttribute('aria-label', /Momentler tahminden sonra çizilir\.$/);
  expect(await cells(page)).toEqual([['50 N ↑', '—', '—'], ['50 N ↓', '—', '—'], ['—', '', '—']]);

  await predictOn(page, MOMENT);
  await svg(page).scrollIntoViewIfNeeded();
  await expect(boltSlider(page)).toHaveValue(MOMENT.demo.value);
  await expect.poll(() => texts(page)).toMatchObject({ right: '50 N × 0,40 m = 20 N·m', left: '50 N × 0,80 m = 40 N·m', total: 'M = −20 + 40 = 20 N·m', product: 'F·d', 'sign-right': '−', 'sign-left': '+' });
  // Toplam çubuğu iki etki çizgisinin tam arasındadır; düşülen parça eksi şeridin altındadır.
  const end = await shapes(page);
  const [right, left] = (await lines(page)) as [number, number];
  expect([end.total!.left, end.total!.left + end.total!.width].map((value) => Math.round(value * 10))).toEqual([left, right].map((value) => Math.round(value * 10)));
  expect([end.right!.sign, end.left!.sign, end.total!.sign]).toEqual(['-1', '1', '1']);
  expect([end.cancelled!.left, end.cancelled!.width]).toEqual([end.right!.left, end.right!.width]);
  // Yaylar: iki satır ve toplam kuvvetlerin yönünü, cıvatadaki karşı momentinkini gösterir. Eksi şerit ve düşülen parça taralıdır.
  expect(await ways(page)).toEqual({
    arrows: ['sağ yukarı load', 'sol aşağı load'],
    turns: ['cıvata ↻ reaction', 'right ↻ minus', 'left ↺ plus', 'total ↺ plus'],
    strips: ['right taralı minus', 'left düz plus', 'cancelled taralı minus', 'total düz plus'],
  });
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await svg(page).innerHTML();
  await page.waitForTimeout(400);
  expect(await svg(page).innerHTML()).toBe(still);
  await expect(page.getByRole('button', { name: /duraklat/i })).toHaveCount(0);

  // Hareket açıkken hazır ayar cıvatayı kaydırarak ortaya getirir: her karede toplam çubuğu aynı yerdedir.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const frames = page.evaluate(
    () =>
      new Promise<Array<[number, string]>>((resolve) => {
        const seen: Array<[number, string]> = [];
        const read = () => {
          const at = (id: string, name: string) => Number(document.querySelector(`[data-strip="${id}"]`)?.getAttribute(name));
          seen.push([at('left', 'width'), `${at('total', 'x').toFixed(2)} ${at('total', 'width').toFixed(2)}`]);
          if (seen.length < 90) requestAnimationFrame(read);
          else resolve(seen);
        };
        requestAnimationFrame(read);
      }),
  );
  await page.getByRole('button', { name: 'Cıvata ortada', exact: true }).click();
  const seen = await frames;
  await expect(boltSlider(page)).toHaveValue('0');
  await expect.poll(async () => (await shapes(page)).left!.width).toBeCloseTo(end.left!.width / 4, 1);
  expect(new Set(seen.map(([, total]) => total)).size).toBe(1);
  expect(new Set(seen.map(([width]) => width.toFixed(1))).size, 'şerit kayarak kısalır').toBeGreaterThan(5);
});
