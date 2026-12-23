import { expect, test, type Page } from './support/test';
import { computeLayout, markOnFace, markOnRim, onEnd, poseOf, type Point } from '@/components/sims/whirl/geometry';
import { REST_ANGLE } from '@/components/sims/whirl/loop';
import { LEGEND } from '@/components/sims/whirl/renderer';
import { NEAR_TEXT, readoutRows, stageLabel, summaryText } from '@/components/sims/whirl/text';
import { whirlSim, type WhirlParams } from '@/lib/sim/whirl.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { WHIRL } from './support/pages/mil-kritik-hizi';
import { applyWideText } from './support/wide-text';

/**
 * Savrulma görünümünün yalnızca tarayıcıda görülen yanları. Ağır yanın yeri, açının yönü, ölçek ve yazıların bütün
 * genişliklerde çakışmaması birim testlerindedir (`tests/unit/whirl-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solve = (state: WhirlParams) => whirlSim.solve({ ...state });
const at = (speed: number, diameter = 30, span = 0.8): WhirlParams => ({ speed, diameter, span });
const [OPEN, END, PEAK] = [at(750), at(4500), at(1500)];
const rowsOf = (state: WhirlParams, locked = false) => readoutRows(solve(state), locked).map((row) => squash(row.value));
const tableOf = (page: Page) => page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
const layoutOf = async (page: Page) => {
  const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(width, height);
};
const poseIn = (state: WhirlParams, angle = REST_ANGLE) => {
  const q = solve(state);
  return poseOf(q.bend as number, ((q.lead as number) * Math.PI) / 180, angle);
};
/** Site renkleri; tuvalin bir noktasındaki renk bunlardan hangisi? Soluk ya da başka renkse '' */
const NAMES = ['--c-static', '--c-dynamic', '--text', '--c-mark'] as const;
const paletteOf = async (page: Page) =>
  (await page.evaluate((ids) => ids.map((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim()), NAMES)).map((hex) =>
    hex.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)),
  );
const colorAt = async (page: Page, palette: number[][], [x, y]: Point): Promise<string> => {
  const [pixel] = await readPixels(page, x, y, 0.5, 0.5);
  return pixel![3] < 240 ? '' : (NAMES[palette.findIndex((color) => Math.hypot(...color.map((channel, i) => channel - pixel![i]!)) < 30)] ?? '');
};

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, WHIRL);
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    // Gösteri sonu, en geniş kavis, duran mil, şeridin iki ucundaki işaretler
    for (const state of [END, PEAK, at(0, 20, 1), at(6000, 40, 0.5), at(500, 20, 1)]) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      for (const [i, value] of [state.speed, state.diameter, state.span].entries()) await slider(page, WHIRL, i).fill(String(value));
      const rows = rowsOf(state);
      await expect.poll(() => tableOf(page), { message: where }).toEqual(rows);
      await canvas(page).scrollIntoViewIfNeeded();
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining([`n = ${state.speed} d/dk`, `kritik hız ${rows[1]}`, `y = ${rows[3]}·e`, `φ = ${rows[5]}`]));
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

test('mil saat yönünün tersine ve yüz kat yavaş döner, durdurulunca kavis yukarıda durur; iki görev fareyle ve klavyeyle tamamlanır; özet her kontrolü izler', async ({ page }) => {
  test.setTimeout(60_000);
  // Görevler için dönüş gerekmez: gösteri hareket azaltılmışken beklemeden sonuna varır.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, WHIRL);
  const [speed, diameter, span] = [0, 1, 2].map((index) => slider(page, WHIRL, index)) as [ReturnType<typeof slider>, ReturnType<typeof slider>, ReturnType<typeof slider>];

  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (target: typeof speed, to: number) => {
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // Aynı devirde önce kalın mil, sonra ince mil: kritik hız çalışma hızının önce üstünde, sonra altındadır.
  await drag(speed, 1500);
  await expect(speed).toHaveValue('1500');
  await expect(page.locator('.alerts .alert--warn')).toHaveText(NEAR_TEXT);
  await drag(diameter, 40);
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await expect(page.locator('.alerts')).toHaveCount(0);
  await drag(diameter, 20);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, WHIRL);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(speed).toHaveValue('750');
  await speed.focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowRight');
  await expect(speed).toHaveValue('1500');
  await diameter.focus();
  await page.keyboard.press('Home');
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await page.keyboard.press('End');
  await expect(taskState(page, 0)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: WhirlParams) => {
    await expect(status).toHaveText(summaryText(solve(state), false));
    expect(await tableOf(page)).toEqual(rowsOf(state));
  };
  await says(at(1500, 40));
  await span.focus();
  await page.keyboard.press('End');
  await says(at(1500, 40, 1));
  await diameter.fill('30');
  await says(at(1500, 30, 1));
  await span.fill('0.8');
  await says(PEAK);

  // Sahte saat: 1500 d/dk ekranda dört saniyede bir turdur; dönmeye başlayan mil kavis yukarıdayken yola çıkar.
  const palette = await paletteOf(page);
  await canvas(page).scrollIntoViewIfNeeded();
  const l = await layoutOf(page);
  const shaftAt = (angle: number) => onEnd(l, poseIn(PEAK, angle).shaft);
  /** Mil merkezinin mavi noktası dört yönden hangisinde? */
  const heading = async () => {
    const found: string[] = [];
    for (const [name, angle] of [['yukarıda', REST_ANGLE], ['solda', Math.PI], ['aşağıda', 1.5 * Math.PI], ['sağda', 0]] as const) {
      if ((await colorAt(page, palette, shaftAt(angle))) === '--c-static') found.push(name);
    }
    return found;
  };
  const stop = page.getByRole('button', { name: 'Dönüşü durdur' });
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(stop).toBeVisible();
  await page.clock.runFor(2000);
  expect(await heading()).toEqual(['aşağıda']);
  // Düğmeye kavis aşağıdayken basılır; duran karede kavis yine yukarıdadır ve öyle kalır: iki hız ancak aynı duruşta karşılaştırılır.
  await stop.click();
  for (const wait of [100, 1500]) {
    await page.clock.runFor(wait);
    expect(await heading()).toEqual(['yukarıda']);
  }
  await page.getByRole('button', { name: 'Mili döndür' }).click();
  const seen: string[][] = [];
  for (let quarter = 0; quarter < 4; quarter++) {
    await page.clock.runFor(1000);
    seen.push(await heading());
  }
  expect(seen).toEqual([['solda'], ['aşağıda'], ['sağda'], ['yukarıda']]);
  // Duran milin durdurulacak dönüşü yoktur.
  await speed.fill('0');
  await expect(page.getByRole('button', { name: /Mili döndür|Dönüşü durdur/ })).toHaveCount(0);
  await speed.fill('50');
  await expect(stop).toBeVisible();
});

test('kilitli kapıda ağır yan ve değerleri yok; gösteri sonu durağan karedir: işaret diskin alt kenarında, G eksenin üstünde; açılışta üst kenarda', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(WHIRL.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['yandan', 'n = 750 d/dk', 'kritik hız 1505 d/dk', 'uçtan', 'eksen O']);
  expect(await tableOf(page)).toEqual(['746 N/mm', '1505 d/dk', '0,50', '—', '—', '—']);
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solve(OPEN), true));
  await expect(page.locator('[data-sim-toolbar] p')).toHaveText('Devri artır, turuncu noktayı izle.');

  const l = await layoutOf(page);
  const palette = await paletteOf(page);
  const ink = (point: Point) => colorAt(page, palette, point);
  /** İki bakışta ağır yanın işareti ve G; mil çizgisi soldaki yatak ile disk arasında */
  const marks = async (state: WhirlParams) => {
    const pose = poseIn(state);
    const [gx, gy] = onEnd(l, pose.centroid);
    return [await ink(markOnRim(l, pose).at), await ink(markOnFace(l, pose)), await ink([gx - 4.5, gy])];
  };
  const none = ['', '', ''];
  const orange = ['--c-dynamic', '--c-dynamic', '--c-dynamic'];
  expect(await marks(OPEN)).toEqual(none);
  expect((await marks(END)).slice(0, 1)).toEqual(['']);

  await predictOn(page, WHIRL);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, WHIRL)).toHaveValue('4500');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['n = 4500 d/dk', 'ağır yan: içte', 'y = 1,12·e', 'φ = 176°']));
  expect(await tableOf(page)).toEqual(rowsOf(END));
  await expect(canvas(page)).toHaveAttribute('aria-label', /Eğilme kaçıklığın 1,12 katı, ağır yan kavisin iç yanında\.$/);
  expect(await marks(END)).toEqual(orange);
  expect((await marks(OPEN))[0]).toBe('');
  // İşaret, mil merkezinin altındadır; kavisin tepesi eksenin üstünde.
  const end = poseIn(END);
  expect(markOnRim(l, end).at[1]).toBeGreaterThan(l.side.y - end.shaft[1] * l.unit);
  expect(end.shaft[1]).toBeGreaterThan(1);

  // Lejantın renkleri çizimdekilerdir: her parça modelin verdiği yerde okunur.
  const key = await page
    .locator('.legend[data-sim-key] li')
    .evaluateAll((items) => items.map((item) => [item.textContent ?? '', getComputedStyle(item.querySelector('.swatch')!).backgroundColor] as const));
  expect(key.map(([text]) => squash(text))).toEqual(LEGEND.map(({ text }) => squash(text)));
  const colorOf = (swatch: string) => {
    const rgb = key[LEGEND.findIndex((item) => item.swatch === swatch)]![1];
    return NAMES[palette.findIndex((color) => rgb === `rgb(${color.join(', ')})`)] ?? '';
  };
  const critical = l.strip.x + (l.strip.w * (solve(END).criticalSpeed as number)) / 6000;
  const quarter: Point = [l.side.x - 0.2 * l.side.scale, l.side.y - (11 / 16) * end.shaft[1] * l.unit];
  expect([await ink(quarter), await ink(markOnRim(l, end).at), await ink([l.end.x - 9, l.end.y]), await ink([critical, l.strip.y])]).toEqual(['shaft', 'heavy', 'axis', 'critical'].map(colorOf));
  expect(['shaft', 'heavy', 'axis', 'critical'].map(colorOf)).toEqual(['--c-static', '--c-dynamic', '--text', '--c-mark']);
  // Taranan yer milin renginin soluğudur; çizimde eksenin öbür yanında, milin değmediği yerde okunur.
  const [swept] = await readPixels(page, quarter[0], l.side.y + 0.3 * end.shaft[1] * l.unit, 0.5, 0.5);
  const soft = key[LEGEND.findIndex((item) => item.swatch === 'whirl')]![1].match(/[\d.]+/g)!.map((part) => 255 * Number(part));
  for (const color of [swept!, soft]) {
    expect(Math.hypot(...palette[0]!.map((channel, i) => channel - color[i]!)), `${color}`).toBeLessThan(30);
    expect(color[3]! > 25 && color[3]! < 128, `${color}`).toBe(true);
  }

  await expect(page.getByRole('button', { name: /döndür|durdur/i })).toHaveCount(0);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  const still = await digestPixels(page, 0, 0, l.width, l.height);
  await page.clock.runFor(1500);
  expect(await digestPixels(page, 0, 0, l.width, l.height)).toBe(still);
  await page.clock.resume();

  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['n = 750 d/dk', 'ağır yan: dışta', 'φ = 8°']));
  expect(await marks(OPEN)).toEqual(orange);
  expect((await marks(END))[0]).toBe('');
  await expect(canvas(page)).toHaveAttribute('aria-label', stageLabel(solve(OPEN), false));
});
