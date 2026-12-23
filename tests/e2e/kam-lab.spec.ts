import { expect, test, type Page } from './support/test';
import { computeLayout } from '@/components/sims/cam/geometry';
import { WAITING } from '@/components/sims/cam/labels';
import { LEGEND } from '@/components/sims/cam/renderer';
import { jumpText, readoutRows, summaryText } from '@/components/sims/cam/text';
import { camSim, type CamParams } from '@/lib/sim/cam.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame } from './support/canvas';
import { activate, openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { KAM, chooseLaw } from './support/pages/kam-profilleri';
import { applyWideText } from './support/wide-text';

/**
 * Kam görünümünün yalnızca tarayıcıda görülen yanları. Çevrenin biçimi, eğriler, iğnelerin yönü, çekicin ve kopan ucun
 * yeri bütün durumlarda birim testlerindedir (`tests/unit/cam-view.test.ts`).
 */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
/** Tablonun hücreleri, satır satır; son satır ivmenin sıçramasıdır. */
const tableOf = (page: Page) =>
  page.locator('.readout tbody td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));
const solve = (state: CamParams) => camSim.solve({ ...state });
const cellsOf = (state: CamParams) => [...readoutRows(solve(state), false).flatMap(({ now, peak }) => [now, peak]), jumpText(solve(state), false)].map(squash);
const at = (law: CamParams['law'], speed: number, theta: number): CamParams => ({ law, speed, theta });
const END = at('constant', 300, 150);
const NAMES = { constant: 'Sabit hız', harmonic: 'Harmonik', cycloidal: 'Sikloid' } as const;
const drawn = async (page: Page) => (await recordedFrame(page)).texts.map(({ text }) => squash(text));
/** Fikstürdeki sırayla: kam açısı, açısal hız */
const [ANGLE, SPEED] = [0, 1];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: tuval yazıları çakışmaz ve taşmaz; değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, KAM);
  // Gösteri sonu, köşe ucun altında, en yüksek tepeler inişte ve basamaklı eğri.
  const states = [END, at('constant', 300, 30), at('cycloidal', 400, 203), at('harmonic', 380, 180)];
  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of states) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await chooseLaw(page, NAMES[state.law]);
      await slider(page, KAM, SPEED).fill(String(state.speed));
      await slider(page, KAM, ANGLE).fill(String(state.theta));
      await expect.poll(() => tableOf(page), { message: where }).toEqual(cellsOf(state));
      const [, path, , speed, , accel] = await tableOf(page);
      await canvas(page).scrollIntoViewIfNeeded();
      const headings = [`tepe ${path}`, `tepe ${speed}`, state.law === 'constant' ? accel! : `tepe ${accel}`, `ω ${state.speed} d/dk`];
      await expect.poll(() => drawn(page), { message: where }).toEqual(expect.arrayContaining(headings));
      const { texts, width } = await recordedFrame(page);
      const found: string[] = [];
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) {
          // Temel dairenin indisi harfine bitişiktir.
          if (a.text === 'r' && b.text === 'b') continue;
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) found.push(`"${a.text}" ile "${b.text}"`);
        }
        if (a.left < -0.5 || a.right > width + 0.5 || a.top < -0.5) found.push(`"${a.text}" taşıyor`);
      });
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('iki görev gösteri sonundan fareyle, açılıştan klavyeyle tamamlanır; tablo ve özet her kontrolü izler', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, KAM);
  const speed = slider(page, KAM, SPEED);
  /** Açısal hızın tutamacını fareyle `to` değerinin yerine sürükler. */
  const drag = async (to: number) => {
    await speed.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await speed.getAttribute('min')), Number(await speed.getAttribute('max')), Number(await speed.inputValue()), (await speed.boundingBox())!];
    const x = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(x(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(speed).toHaveValue(String(to));
  };
  const press = (law: string) => page.locator('.controls .segment').filter({ hasText: law }).click();
  // Sabit hızda kam ne kadar hızlı olursa olsun görev bitmez: tepesi sınırsızdır.
  await drag(380);
  await press('Harmonik');
  await expect(taskState(page, 0)).toHaveText('✓');
  await press('Sikloid');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await drag(240);
  await expect(taskState(page, 1)).toHaveText('✓');

  // Baştan: klavyeyle, açılış durumundan. Ok tuşları radyo düğmelerini gezer, kaydırıcıyı yirmişer oynatır.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await openGateAfterDemoOf(page, KAM);
  await activate(page, page.locator('.controls').getByRole('button', { name: 'Sıfırla' }));
  await expect(slider(page, KAM, ANGLE)).toHaveValue('0');
  const radio = (name: string) => page.locator('.controls').getByRole('radio', { name, exact: true });
  await speed.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(speed).toHaveValue('360');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await radio('Sabit hız').focus();
  await page.keyboard.press('ArrowRight');
  await expect(radio('Harmonik')).toBeChecked();
  await expect(taskState(page, 0)).toHaveText('✓');
  await page.keyboard.press('ArrowRight');
  await expect(radio('Sikloid')).toBeChecked();
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await speed.focus();
  await page.keyboard.press('Home');
  await expect(taskState(page, 1)).toHaveText('✓');

  const status = page.locator('.view > [role="status"]');
  const says = async (state: CamParams) => {
    await expect(status).toHaveText(summaryText(state, solve(state), false));
    expect(await tableOf(page)).toEqual(cellsOf(state));
  };
  await says(at('cycloidal', 200, 0));
  await slider(page, KAM, ANGLE).fill('75');
  await says(at('cycloidal', 200, 75));
  await speed.fill('320');
  await says(at('cycloidal', 320, 75));
  await chooseLaw(page, 'Harmonik');
  await says(at('harmonic', 320, 75));
});

test('kilitli kapıda hız, ivme ve çekiç yok; gösteri sonu durağan karedir: iğneler köşelerde yukarı, aşağı, aşağı, yukarı bakar; telefonda kam açısı kaydırıcısı ile izleyicinin ucu birlikte görünür; yasa değişince kırmızı gider', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(KAM.url);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toEqual(['izleyici', 'ω 300 d/dk', 'kam', 'r', 'b', 'yol s', 'hız v', 'ivme a', 'tepe 20,0 mm', '20', '0', ...WAITING, 'θ', '0', '30', '120', '180', '270', '360°']);
  expect(await tableOf(page)).toEqual(['0,0 mm', '20,0 mm', '—', '—', '—', '—', '—']);
  await expect(page.locator('[data-sim-toolbar] p')).toHaveText('Kam açısını oynat: uç, kama sarılı eğriyi okuyor. Sonra yasayı değiştir.');
  await expect(canvas(page)).toHaveAttribute('aria-label', /Kam açısı 0°: izleyici altta bekliyor, yol 0,0\smm\. Hız ve ivme tahminden sonra çizilir\.$/);

  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const { cam, strips } = computeLayout(size.width, size.height);
  const names = ['--c-static', '--c-dynamic', '--text', '--bad', '--warn'] as const;
  const colors = await page.evaluate((ids) => ids.map((id) => getComputedStyle(document.documentElement).getPropertyValue(id).trim()), names);
  const palette = colors.map((hex) => hex.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16)));
  /** Tuvalin modelin verdiği noktasındaki renk: temadaki adı; boş ya da soluk dolguysa '' */
  const colorAt = async (x: number, y: number): Promise<string> => {
    const [pixel] = await readPixels(page, x - 0.5, y - 0.5, 1, 1);
    const name = names[palette.findIndex((color) => Math.hypot(...color.map((channel, i) => channel - pixel![i]!)) < 45)];
    return name !== undefined && pixel![3] > 200 ? name : '';
  };
  /** Şeridin bir açısında ve değerinde */
  const strip = (id: 's' | 'v' | 'a', angle: number, value: number) => colorAt(strips[id].x + (strips[id].w * angle) / 360, strips[id].zero - value * strips[id].unit);
  /** İğnenin gövdesi: köşede sıfırın 45 birim üstü ve altı */
  const spikes = () => Promise.all([30, 120, 180, 270].map(async (corner) => [await strip('a', corner, 45), await strip('a', corner, -45)]));
  /** Kamın üstünde, köşeden `out` mm dışarıda; izleyici üstte (90°) ve kam saat yönünün tersine döner */
  const mark = (corner: number, radius: number, theta: number, out: number) => {
    const way = ((90 - corner + theta) * Math.PI) / 180;
    return colorAt(cam.cx + (radius + out) * cam.scale * Math.cos(way), cam.cy - (radius + out) * cam.scale * Math.sin(way));
  };
  expect(await spikes()).toEqual([['', ''], ['', ''], ['', ''], ['', '']]);
  expect([await strip('v', 75, 0.4), await strip('v', 225, -0.4)]).toEqual(['', '']);
  expect([await mark(30, 40, 0, -6), await mark(270, 40, 0, -6), await mark(120, 60, 0, 12)]).toEqual(['', '', '']);
  // Yol iki yerde de çizilidir: şeritte ve kamın çevresinde (sırası gelen çıkış sağdadır).
  expect([await strip('s', 75, 10), await mark(75, 50, 0, 0), await mark(225, 50, 0, 0)]).toEqual(['--c-static', '--c-static', '--c-static']);

  await predictOn(page, KAM);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, KAM)).toHaveValue('150');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['tepe 0,400 m/s', 'sınırsız', 's']));
  expect(await tableOf(page)).toEqual(cellsOf(END));
  await expect(page.locator('.readout thead th')).toHaveText(['İzleyici', "θ = 150°'de", 'Tepe, bir turda']);
  const [red, none] = ['--bad', ''];
  expect(await spikes()).toEqual([[red, none], [none, red], [none, red], [red, none]]);
  expect([await strip('v', 75, 0.4), await strip('v', 225, -0.4)]).toEqual(['--c-dynamic', '--c-dynamic']);
  // Çekiç köşenin içinde, kopan uç dışındadır; kam 150° dönmüştür.
  expect([await mark(30, 40, 150, -6), await mark(30, 40, 150, 6), await mark(270, 40, 150, -6)]).toEqual([red, none, red]);
  expect([await mark(120, 60, 150, 12), await mark(120, 60, 150, -9), await mark(180, 60, 150, 12)]).toEqual([red, none, red]);
  // İzleyicinin ucu 20 mm kalkmıştır: ucun hemen üstü beyaz, altı yolun mavi çubuğudur.
  expect([await colorAt(cam.cx, cam.cy - 66 * cam.scale), await colorAt(cam.cx, cam.cy - 50 * cam.scale)]).toEqual(['--text', '--c-static']);
  // Kam açısını oynatan parmak ekranın en altındayken o uç ekrandadır; tarayıcı çubukları açıkken (700 px) de sığar.
  const angle = slider(page, KAM, ANGLE);
  await angle.evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  await expect(angle).toBeInViewport({ ratio: 0.5 });
  expect((await canvas(page).boundingBox())!.y + cam.cy - 60 * cam.scale, 'ucun ekrandaki yeri').toBeGreaterThan(844 - 700);
  await expect(canvas(page)).toHaveAttribute('aria-label', /izleyici üstte bekliyor, yol 20,0\smm, .* dört köşe var\. 30° ve 270°'de ivme yukarı iğnedir: kam izleyiciye vurur\. 120° ve 180°'de aşağı iğnedir: izleyici kamdan kopar\.$/);

  const key = await page
    .locator('.legend[data-sim-key] li')
    .evaluateAll((items) => items.map((item) => [item.textContent ?? '', getComputedStyle(item.querySelector('.swatch')!).backgroundColor]));
  expect(key.map(([text, color]) => [squash(text!), color])).toEqual(LEGEND.map(({ text }, i) => [squash(text), `rgb(${palette[i]!.join(', ')})`]));
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);

  // Harmonikte köşe, iğne ve çekiç gider, basamak gelir; sikloidde o da gider.
  await chooseLaw(page, 'Harmonik');
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toContain('tepe 39,5 m/s²');
  expect(await spikes()).toEqual([[none, none], [none, none], [none, none], [none, none]]);
  expect([await strip('a', 30, 20), await strip('a', 120, -20), await strip('a', 180, -20), await strip('a', 270, 20)]).toEqual(Array.from({ length: 4 }, () => '--warn'));
  expect([await mark(30, 40, 150, -6), await mark(120, 60, 150, 12)]).toEqual([none, none]);
  await chooseLaw(page, 'Sikloid');
  await expect.poll(() => drawn(page)).toContain('tepe 50,3 m/s²');
  expect([await strip('a', 30, 20), await strip('a', 120, -20), await strip('a', 52.5, 50.27)]).toEqual([none, none, '--text']);
});
