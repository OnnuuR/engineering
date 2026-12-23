import { expect, test, type Page } from './support/test';
import { computeLayout, type Layout } from '@/components/sims/gyroscope/geometry';
import { LEGEND, summaryText, type SwatchId } from '@/components/sims/gyroscope/text';
import { gyroscopeSim, type GyroscopeParams } from '@/lib/sim/gyroscope.sim';
import { canvas, digestPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { JIROSKOP, setWheel } from './support/pages/jiroskopik-etki';
import { applyWideText } from './support/wide-text';

/**
 * Dönen tekerin görünümünün yalnızca tarayıcıda görülen yanları. Okların boyu ve yönü, çentikler ve yazıların bütün
 * ızgarada çakışmaması birim testlerindedir (`gyroscope-view.test.ts`); burada gerçek yazı tipiyle yazılar ve tablo,
 * milin ekrandaki dolanma hızı ve yönü, görevler, kilit ve renklerin yeri sınanır. Beklenen değerler elle yazılmıştır.
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const spinOption = (page: Page, name: 'H oku tekere doğru' | 'H oku tekerin tersine') => page.locator('.controls').getByRole('radio', { name, exact: true });
/** Tablonun değerleri: moment, dolanma hızı, bir saniyelik açı, tur, yön */
const cells = async (page: Page) => (await page.locator('.readout tbody td').allTextContents()).map(squash);
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const sizeOf = (page: Page) => canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));

/** Rengin, verilen noktanın en çok 2 px yakınındaki en benzer opak piksele uzaklığı (0-441). Saydam dolgu (dilim) sayılmaz. */
const distanceAt = (page: Page, points: ReadonlyArray<{ at: readonly [number, number]; color: string }>) =>
  canvas(page).evaluate((el, list) => {
    const surface = el as HTMLCanvasElement;
    const k = surface.width / surface.clientWidth;
    const ctx = surface.getContext('2d')!;
    return list.map(({ at: [x, y], color }) => {
      const [r, g, b] = color.match(/[\d.]+/g)!.map(Number) as [number, number, number];
      const { data } = ctx.getImageData(Math.round((x - 2) * k), Math.round((y - 2) * k), Math.round(4 * k) + 1, Math.round(4 * k) + 1);
      let best = 441;
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 240) best = Math.min(best, Math.hypot(data[i]! - r, data[i + 1]! - g, data[i + 2]! - b));
      return Math.round(best);
    });
  }, points);

/** Açıklama listesindeki rengin kendisi (`rgb(…)`) */
const swatch = (page: Page, id: SwatchId) => page.locator(`.legend .swatch--${id}`).evaluate((el) => getComputedStyle(el).backgroundColor);

/**
 * Durağan karede her rengin durması gereken yer, elle: H oku mafsaldan `side` yönüne 0,196·ω uzunluğunda; itiş ucundan
 * yukarı, Ω·1 s'lik yay; ağırlık tekerin ortasından aşağı, tepki mafsaldan yukarı; dönme yayı tekerin dış yarısında.
 */
function places(l: Layout, { omega, d, spin }: GyroscopeParams): Record<'momentum' | 'momentumSide' | 'push' | 'weight' | 'support' | 'spin', readonly [number, number]> {
  const side = spin === 'out' ? 1 : -1;
  const radius = 0.196 * omega * l.arrow;
  const half = (24.525 * d) / (0.196 * omega) / 2;
  const view = (22 * Math.PI) / 180;
  const hub = l.side.x + d * l.length * Math.cos(view);
  const rim = 0.28 * l.length;
  return {
    momentum: [l.dial.x + side * 0.72 * radius, l.dial.y],
    momentumSide: [l.side.x + side * 0.85 * radius * Math.cos(view), l.side.y],
    push: [l.dial.x + side * radius * Math.cos(half * 0.7), l.dial.y - radius * Math.sin(half * 0.7)],
    weight: [hub, l.side.y + 0.4 * rim],
    support: [l.side.x, l.side.y - 0.4 * rim],
    spin: [hub + 0.74 * rim * Math.cos(0.5) * Math.sin(view), l.side.y - 0.74 * rim * Math.sin(0.5)],
  };
}

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, JIROSKOP);
  const [out, into] = ['saat yönünün tersine', 'saat yönünde'];
  const states: Array<[Parameters<typeof setWheel>[1], string[]]> = [
    [['60', '0.15', 'H oku tekere doğru'], ['3,68 N·m', '0,31 rad/s', '17,9°', '20,1 s', out!]],
    [['60', '0.05', 'H oku tekerin tersine'], ['1,23 N·m', '0,10 rad/s', '6,0°', '60,3 s', into!]],
    [['20', '0.2', 'H oku tekere doğru'], ['4,91 N·m', '1,25 rad/s', '71,7°', '5,0 s', out!]],
    [['20', '0.05', 'H oku tekerin tersine'], ['1,23 N·m', '0,31 rad/s', '17,9°', '20,1 s', into!]],
    [['25', '0.15', 'H oku tekere doğru'], ['3,68 N·m', '0,75 rad/s', '43,0°', '8,4 s', out!]],
  ];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const [state, rows] of states) {
      const where = `${state.join(' ')}${spacing ? ', geniş aralık' : ''}`;
      await setWheel(page, state, new RegExp(`^${rows[3]!.replace(' ', '\\s')}$`));
      expect(await cells(page), where).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      const expected = ['yandan', 'üstten', 'mafsal', '24,5 N', 'yukarı', 'ağırlık', '24,5 N', 'aşağı', '1 saniyede', rows[2], 'bir tur', rows[3], 'H', 'M'];
      await expect.poll(() => drawn(page), { message: where }).toEqual(expected);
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

test('mil modelin hızıyla dolanır, yönü H okuyla döner ve durdurulur; iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; özet her kontrolü izler', async ({ page }) => {
  test.setTimeout(60_000);
  await openGateAfterDemoOf(page, JIROSKOP);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await sizeOf(page);
  const l = computeLayout(size.width, size.height);
  /**
   * H okunun açısı [rad]: okun gövdesini kesen dört halkadaki opak mavi piksellerin ortası. Halkalar okun ucundan uzaktır:
   * gövde ile ucun birleştiği yerde pikseller yarı saydamdır, orada okunan açı okun yönüne göre kayar ya da hiç çıkmaz.
   */
  const angle = (omega: number) =>
    canvas(page).evaluate(
      (el, { x, y, length }) => {
        const surface = el as HTMLCanvasElement;
        const k = surface.width / surface.clientWidth;
        // Tuval bir kez okunur: her piksel için ayrı okuma yavaştır.
        const { data, width } = surface.getContext('2d')!.getImageData(0, 0, surface.width, surface.height);
        let [sx, sy] = [0, 0];
        for (const share of [0.35, 0.45, 0.55, 0.65]) {
          for (let i = 0; i < 720; i++) {
            const [dx, dy] = [Math.cos((i * Math.PI) / 360), Math.sin((i * Math.PI) / 360)];
            const pixel = 4 * (Math.floor((y - share * length * dy) * k) * width + Math.floor((x + share * length * dx) * k));
            const [red, green, blue, alpha] = data.subarray(pixel, pixel + 4);
            if (alpha! > 240 && Math.hypot(red! - 106, green! - 168, blue! - 255) < 12) [sx, sy] = [sx + dx, sy + dy];
          }
        }
        if (sx === 0 && sy === 0) throw new Error('halkalarda H oku yok');
        return Math.atan2(sy, sx);
      },
      { x: l.dial.x, y: l.dial.y, length: 0.196 * omega * l.arrow },
    );
  /**
   * İki saniyede dönülen açı [rad], elle: 2·M/H = 2 × 24,525·d / (0,196·ω). Tekere doğru bakan ok saat yönünün tersine
   * (artı), tekerin tersine bakan ok saat yönünde dolanır. Saat durdurulur: kareleri yalnızca `runFor` ilerletir, açı
   * makinenin yüküne bağlı değildir. Hepsi yarım turdan kısadır.
   */
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  for (const [omega, d, name, expected] of [
    [60, 0.15, 'H oku tekere doğru', 0.626],
    [30, 0.15, 'H oku tekere doğru', 1.251],
    [20, 0.2, 'H oku tekere doğru', 2.503],
    [30, 0.15, 'H oku tekerin tersine', -1.251],
    [60, 0.15, 'H oku tekerin tersine', -0.626],
  ] as const) {
    await slider(page, JIROSKOP, 0).fill(String(omega));
    await slider(page, JIROSKOP, 1).fill(String(d));
    await spinOption(page, name).check({ force: true });
    await expect(page.locator('.readout tbody td').last()).toHaveText(expected > 0 ? 'saat yönünün tersine' : 'saat yönünde');
    await page.clock.runFor(100);
    const from = await angle(omega);
    await page.clock.runFor(2000);
    const to = await angle(omega);
    const turned = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    expect(Math.abs(turned - expected), `${omega} rad/s, ${d} m, ${name}: ${turned.toFixed(3)} rad`).toBeLessThan(0.04);
  }
  await page.clock.resume();
  await page.getByRole('button', { name: 'Hareketi durdur' }).click();
  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  await expect
    .poll(async () => {
      const before = await digest();
      await page.waitForTimeout(300);
      return (await digest()) === before;
    })
    .toBe(true);
  await expect(page.getByRole('button', { name: 'Hareketi sürdür', exact: true })).toBeVisible();

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, JIROSKOP, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(1, 0.07);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(1, 0.2);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(0, 54);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan. Hareket yukarıda sınandı; burada azaltılır ki gösteri beklenmesin.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, JIROSKOP);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  const [omega, d] = [slider(page, JIROSKOP, 0), slider(page, JIROSKOP, 1)];
  await expect(omega).toHaveValue('30');
  await spinOption(page, 'H oku tekere doğru').focus();
  await page.keyboard.press('ArrowRight');
  await expect(spinOption(page, 'H oku tekerin tersine')).toBeChecked();
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await d.focus();
  await page.keyboard.press('Home');
  await expect(taskState(page, 0)).toHaveText('✓');
  await page.keyboard.press('End');
  await omega.focus();
  await page.keyboard.press('End');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft');
  await expect(omega).toHaveValue('58');
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: GyroscopeParams) => expect(status).toHaveText(summaryText(gyroscopeSim.solve({ ...state }), false));
  await says({ omega: 58, d: 0.2, spin: 'in' });
  await omega.fill('40');
  await says({ omega: 40, d: 0.2, spin: 'in' });
  await d.fill('0.1');
  await says({ omega: 40, d: 0.1, spin: 'in' });
  await spinOption(page, 'H oku tekere doğru').check({ force: true });
  await says({ omega: 40, d: 0.1, spin: 'out' });
});

test('kilitli kapıda H oku, kuvvet ve değer yok; kapıdan sonra durağan karede her renk açıklamadaki anlamının yerindedir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(JIROSKOP.url);
  await canvas(page).scrollIntoViewIfNeeded();
  const size = await sizeOf(page);
  const l = computeLayout(size.width, size.height);
  await expect.poll(() => drawn(page)).toEqual(['yandan', 'üstten']);
  const color = { momentum: await swatch(page, 'momentum'), push: await swatch(page, 'push'), support: await swatch(page, 'support'), spin: await swatch(page, 'spin') };
  expect(new Set(Object.values(color)).size).toBe(4);
  const probe = (state: GyroscopeParams) => {
    const at = places(l, state);
    return distanceAt(page, [
      { at: at.momentum, color: color.momentum },
      { at: at.momentumSide, color: color.momentum },
      { at: at.push, color: color.push },
      { at: at.weight, color: color.push },
      { at: at.support, color: color.support },
      { at: at.spin, color: color.spin },
    ]);
  };
  const open: GyroscopeParams = { omega: 30, d: 0.15, spin: 'out' };
  const locked = await probe(open);
  for (const distance of locked.slice(0, 5)) expect(distance, `kilitli: ${locked}`).toBeGreaterThan(60);
  expect(await cells(page)).toEqual(['—', '—', '—', '—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', /öbür oklar ve değerler tahminden sonra görünür\.$/);

  await predictOn(page, JIROSKOP);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, JIROSKOP)).toHaveValue('60');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['17,9°', '20,1 s', 'H', 'M']));
  expect(await cells(page)).toEqual(['3,68 N·m', '0,31 rad/s', '17,9°', '20,1 s', 'saat yönünün tersine']);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const seen = await probe({ ...open, omega: 60 });
  for (const distance of seen) expect(distance, `gösteri sonu: ${seen}`).toBeLessThan(12);
  const digest = () => digestPixels(page, 0, 0, size.width, size.height);
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // Dönme yönü terslenince H oku iki bakışta da öbür yana geçer; itiş yine yukarıdır, ağırlık ile tepki kıpırdamaz.
  await spinOption(page, 'H oku tekerin tersine').check({ force: true });
  await expect.poll(digest).not.toBe(still);
  const flipped = await probe({ ...open, omega: 60, spin: 'in' });
  for (const distance of flipped) expect(distance, `ters yön: ${flipped}`).toBeLessThan(12);
  const before = await probe({ ...open, omega: 60 });
  for (const distance of before.slice(1, 3)) expect(distance, `eski yer: ${before}`).toBeGreaterThan(60);
});
