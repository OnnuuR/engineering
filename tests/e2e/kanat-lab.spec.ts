import { expect, test, type Page } from './support/test';
import { computeLayout, keyShapes, sceneGeometry, type Layout } from '@/components/sims/airfoil/geometry';
import { LEGEND } from '@/components/sims/airfoil/renderer';
import { readoutRows, sceneTexts, summaryText } from '@/components/sims/airfoil/text';
import type { ProfileId } from '@/lib/physics/airfoil';
import { airfoilSim, type AirfoilParams } from '@/lib/sim/airfoil.sim';
import { canvas, digestPixels, readPixels, recordCanvas, recordedFrame, type Frame, type Rgba } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { KANAT } from './support/pages/kanat-tasimasi';
import { applyWideText } from './support/wide-text';

/**
 * Kanat görünümünün yalnızca tarayıcıda görülen dört yanı. Yerleşimin saf modülden gelen gerçekleri
 * (yazıların 63 durumda dört genişlikte, üç ölçümle çakışmaması; duman zerrelerinin gövdeye girmemesi;
 * kilitliyken ayraç, ok ve yazı yok; döngünün sayacı) birim testlerindedir (`tests/unit/airfoil*.test.ts`);
 * burada gerçek yazı tipiyle yazılar ve tablo, iki görevin açılıştan ve gösteri sonundan fareyle ve
 * klavyeyle tamamlanması, kilitli kapı ile gösteri sonunun durağan karesi, telefonda ayraç boyu ve
 * değişiklikten sonra kahraman karesinin ekranda kalması (W28) sınanır.
 */

const alphaSlider = (page: Page) => slider(page, KANAT, 0);
const profileRadio = (page: Page, name: string) => page.locator('.controls').getByRole('radio', { name, exact: true });
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solved = (state: AirfoilParams) => airfoilSim.solve({ ...state });
const NAMES: Record<ProfileId, string> = { cambered: 'Kamburlu', symmetric: 'Simetrik', inverted: 'Sırtüstü' };

type Rect = Pick<Frame['texts'][number], 'left' | 'right' | 'top' | 'bottom'>;
const overlap = (a: Rect, b: Rect, slack: number) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;

/** Simülasyonu öğrencinin kontrolleriyle duruma getirir. */
async function setState(page: Page, state: AirfoilParams): Promise<void> {
  // Radyo düğmesi görsel olarak gizlidir; öğrenci etiketine tıklar.
  await page.locator('.controls').getByText(NAMES[state.profile], { exact: true }).click();
  await expect(profileRadio(page, NAMES[state.profile])).toBeChecked();
  await alphaSlider(page).fill(String(state.alpha));
}

/** Tuvalin CSS boyutundaki yerleşim: görünümün kullandığı saf işlevle. */
async function layoutOf(page: Page): Promise<Layout> {
  const box = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(box.width, box.height);
}

/** Tablonun beş değeri: varış, taşıma, eşit geçiş kuramı, katsayı, tünel. */
const tableOf = (page: Page) =>
  page.locator('.readout tbody tr td').evaluateAll((cells) => cells.map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()));

/** Kahraman karesinin geometrisi (yürüyen darbe yok) */
const heroGeometry = (l: Layout, state: AirfoilParams, locked = false) =>
  sceneGeometry(l, { ...state, lift: solved(state).lift as number, locked, age: null });

/** Görevin satırı ve onay işareti */
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');

/** Tuvaldeki yazılar, satırlarıyla birleştirilmiş: ayraç yazısı iki satır olabilir, eşit geçiş yazısı üç. */
function joined(frame: Frame): string[] {
  return frame.texts.map((text) => squash(text.text));
}

/**
 * Uç durumlar: açılış, gösteri sonu, üç kanadın iki ucu ve üç sıfır taşıma durumu (ok yok, ayraç neredeyse kapalı,
 * simetrikte "ikisi aynı anda").
 */
const STATES: ReadonlyArray<AirfoilParams> = [
  { alpha: 4, profile: 'cambered' },
  { alpha: 8, profile: 'cambered' },
  { alpha: 10, profile: 'cambered' },
  { alpha: -10, profile: 'cambered' },
  { alpha: -4, profile: 'cambered' },
  { alpha: 10, profile: 'symmetric' },
  { alpha: 0, profile: 'symmetric' },
  { alpha: -10, profile: 'inverted' },
  { alpha: 4, profile: 'inverted' },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, dumana, kanada, oka ve ayraca binmez; değerler tablodakidir', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, KANAT);

  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await setState(page, state);
      const q = solved(state);
      const rows = readoutRows(q, false).map((row) => squash(row.value));
      await expect.poll(async () => tableOf(page), { message: where }).toEqual(rows);
      // Görünmeyen tuval çizilmez: kayıt okunmadan önce tuval ekrana getirilir.
      await canvas(page).scrollIntoViewIfNeeded();
      const scene = sceneTexts(q);
      await expect.poll(async () => joined(await recordedFrame(page)).includes(squash(scene.liftText)), { message: where }).toBe(true);
      const frame = await recordedFrame(page);
      const drawn = joined(frame);
      // Sayılar tuval yazısının kendi işlevinden değil tablodan beklenir: ayraç yazısı varış satırıdır, L′ yazısı
      // taşıma satırının yönsüz hâlidir (yön oktan okunur), kuramın yazısı eşit geçiş satırıdır (aşağıysa yönüyle).
      const [gap, lift, et] = rows as [string, string, string];
      const expected = [gap, `L′ ${lift.replace(/ (?:yukarı|aşağı)$/u, '')}`, `eşit geçiş kuramı: ${et.replace(/ yukarı$/u, '')}`];
      expect([squash(scene.gapLines.join(' ')), squash(scene.liftText), squash(scene.etText)], where).toEqual(expected);
      // Her yazı satır satır çizilir; satırlar art arda birleşince üç yazı çıkar, başka yazı yok.
      const all = drawn.join(' ');
      for (const text of expected) expect(all, where).toContain(text);
      expect(drawn.join('').length, where).toBe(expected.join('').length - (drawn.length - expected.length));

      const l = await layoutOf(page);
      const shapes = keyShapes(heroGeometry(l, state));
      const found: string[] = [];
      frame.texts.forEach((a, i) => {
        for (const b of frame.texts.slice(i + 1)) if (overlap(a, b, 0.5)) found.push(`"${a.text}" ile "${b.text}"`);
        for (const [name, box] of shapes) if (overlap(a, box, 0.5)) found.push(`"${a.text}" ${name} üstünde`);
        if (a.left < -0.5 || a.right > frame.width + 0.5 || a.top < -0.5 || a.bottom > l.height + 0.5) found.push(`"${a.text}" tuvalden taşıyor`);
        if (a.squeezed) found.push(`"${a.text}" sıkıştırılmış`);
      });
      expect([...new Set(found)], where).toEqual([]);
      if (!spacing) {
        const tableOverflow = await page
          .locator('.readout')
          .first()
          .evaluate((el) => (el.querySelector('table') as HTMLElement).scrollWidth - el.clientWidth);
        expect(tableOverflow, where).toBeLessThanOrEqual(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('W28 ve iki görev: kahraman karesindeyken açı değişince kare yerinde kalır; görevler gösteri sonundan da açılıştan da tamamlanır, fareyle ve klavyeyle', async ({
  page,
}) => {
  // Hareket açık: duman döngüsü (W28) yalnızca böyle çalışır. İki sayfa açılışı ve bir döngü turu beklenir.
  test.setTimeout(60_000);
  await page.clock.install();
  await recordCanvas(page);
  const row = (label: string) => page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');
  const liftRow = () => row('Taşıma (model)');
  /** Fareyle kaydırıcının tutamacını, değerin aralıktaki payına denk gelen yere sürükler. */
  const dragTo = async (target: number) => {
    const box = (await alphaSlider(page).boundingBox())!;
    const value = Number(await alphaSlider(page).inputValue());
    const at = (a: number) => box.x + 8 + ((a + 10) / 20) * (box.width - 16);
    const y = box.y + box.height / 2;
    await page.mouse.move(at(value), y);
    await page.mouse.down();
    await page.mouse.move(at(target), y, { steps: 8 });
    await page.mouse.up();
  };
  const status = page.locator('.view > [role="status"]');

  // Gösteri sonu (kamburlu, 8°).
  await openGateAfterDemoOf(page, KANAT);
  await expect(profileRadio(page, 'Kamburlu')).toBeChecked();
  await expect(liftRow()).toHaveText(/^771\sN\/m yukarı$/);

  // W28: kahraman karesindeyken açı bir adım değişir (8° → 7°); kare 1 s sonra hâlâ yeni durumun ayracı ve
  // dumanıyla tuvaldedir, darbe yeniden yürümeden önce bekleme baştan sayılır.
  // Sayfanın saatini test yürütür: gerçek saatle, yavaş bir makinede evre test okuyana dek geçiyordu.
  const stage = page.locator('.stage');
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  /** Saati 100 ms ilerletir ve tek kare çizdirir: görünüm bir karede en çok 0,1 s'lik yol alır. */
  const step = () => page.clock.fastForward(100);
  /** Saati, kare istenen evreye girene dek yürütür. */
  const runUntilHero = async (value: 'true' | 'false', steps: number) => {
    for (let i = 0; i < steps && (await stage.getAttribute('data-hero')) !== value; i++) await step();
    await expect(stage).toHaveAttribute('data-hero', value);
  };
  // Bir döngü turu: darbe yürür ("false") ve kahraman karesine varır ("true"); bekleme o an başlar.
  await runUntilHero('false', 60);
  await runUntilHero('true', 150);
  // Bekleme 2,5 s, solma 0,5 s sürer; değişiklik beklemenin sonuna doğru yapılır. Sayaç sıfırlanmasaydı
  // darbe değişiklikten en geç 0,8 s sonra yeniden yürürdü.
  for (let i = 0; i < 22; i++) await step();
  await alphaSlider(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(alphaSlider(page)).toHaveValue('7');
  /** Saat yürürken kare her adımda kahraman karesidir. */
  const holds = async (steps: number) => {
    for (let i = 0; i < steps; i++) {
      await step();
      expect(await stage.getAttribute('data-hero'), `${i + 1}. adım`).toBe('true');
    }
  };
  // Yeni durumun dumanı ilk karelerde hesaplanır (o ana dek kare dumansızdır); sonra 1 s dolana dek kare yerindedir.
  for (let i = 0; i < 5; i++) await step();
  await holds(5);
  // Tuvalde yeni durumun ayraç yazısı ve iki renkli duman var.
  const q = solved({ alpha: 7, profile: 'cambered' });
  const gap = squash(readoutRows(q, false)[0]!.value);
  expect(joined(await recordedFrame(page)).join(' ')).toContain(gap);
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const pixels = await readPixels(page, 0, 0, size.width, size.height);
  const color = async (name: string) => {
    const css = await page.locator(`.legend .swatch--${name}`).evaluate((el) => getComputedStyle(el).backgroundColor);
    return (css.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  };
  const [upper, lower] = [await color('upper'), await color('lower')];
  const count = (c: number[]) => pixels.filter((p) => p[3] > 200 && Math.hypot(p[0] - c[0]!, p[1] - c[1]!, p[2] - c[2]!) < 40).length;
  expect(count(upper), 'üst duman').toBeGreaterThan(100);
  expect(count(lower), 'alt duman').toBeGreaterThan(100);
  // Değişiklikten sonra 2,4 s boyunca kare hep kahraman karesidir (yeni bekleme 2,5 s + solma).
  await holds(14);
  // Döngü sürer: kahraman karesi kalıcı değildir, darbe solup yeniden yürür.
  await runUntilHero('false', 60);
  await page.clock.resume();
  // Görevlerin harekete ihtiyacı yok: duman döngüsü makineyi boşuna çalıştırmasın.
  await page.emulateMedia({ reducedMotion: 'reduce' });

  // Görev 1 fareyle (açıyı aşağı sürükle), görev 2 klavyeyle (kanat ok tuşuyla, açı ok tuşlarıyla).
  await dragTo(-7);
  await expect.poll(async () => Number(await alphaSlider(page).inputValue())).toBeLessThanOrEqual(-5);
  await expect(liftRow()).toHaveText(/^\d+\sN\/m aşağı$/);
  await expect(taskState(page, 0)).toHaveText('✓');
  const alpha = Number(await alphaSlider(page).inputValue());
  await expect(status).toHaveText(summaryText(solved({ alpha, profile: 'cambered' }), false));
  await expect(status).toContainText(/^Kamburlu kanat, /);
  // Kanat ok tuşuyla değişir: özet yeni kanadı ve taşımasını söyler (kanadı yok sayan özet burada düşer).
  await profileRadio(page, 'Kamburlu').focus();
  await page.keyboard.press('ArrowRight');
  await expect(profileRadio(page, 'Simetrik')).toBeChecked();
  await expect(status).toHaveText(summaryText(solved({ alpha, profile: 'symmetric' }), false));
  // Özetin işlevinden bağımsız: kanadın adı ve tablodaki taşıma özette.
  await expect(status).toContainText(/^Simetrik kanat, /);
  expect(await status.textContent()).toContain(await liftRow().textContent());
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await alphaSlider(page).focus();
  for (let k = alpha; k < 0; k++) await page.keyboard.press('ArrowRight');
  await expect(alphaSlider(page)).toHaveValue('0');
  await expect(liftRow()).toHaveText(/^0\sN\/m$/);
  await expect(row('Firar kenarına varış')).toHaveText('ikisi aynı anda');
  await expect(taskState(page, 1)).toHaveText('✓');
  await expect(status).toHaveText(summaryText(solved({ alpha: 0, profile: 'symmetric' }), false));

  // Açılış (kamburlu, 4°), ilerlemesi boş yeni bir ziyaretçi: görev 1 klavyeyle, görev 2 fareyle.
  await page.evaluate(() => localStorage.clear());
  await openGateAfterDemoOf(page, KANAT);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await page.locator('.controls').getByRole('button', { name: 'Sıfırla', exact: true }).click();
  await expect(alphaSlider(page)).toHaveValue('4');
  await expect(liftRow()).toHaveText(/^516\sN\/m yukarı$/);
  await alphaSlider(page).focus();
  await page.keyboard.press('Home');
  await expect(alphaSlider(page)).toHaveValue('-10');
  await expect(liftRow()).toHaveText(/^388\sN\/m aşağı$/);
  await expect(taskState(page, 0)).toHaveText('✓');
  await page.locator('.controls').getByText('Simetrik', { exact: true }).click();
  await expect(profileRadio(page, 'Simetrik')).toBeChecked();
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await dragTo(0);
  await expect(alphaSlider(page)).toHaveValue('0');
  await expect(liftRow()).toHaveText(/^0\sN\/m$/);
  await expect(taskState(page, 1)).toHaveText('✓');
});

test('kilitli kapıda ayraç, ok ve sayı yok; kapıdan sonra gösteri sonu durağan bir karedir; 390 px telefonda ayraç en az 60 CSS piksel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(KANAT.url);
  await expect(page.locator('.gate')).not.toHaveClass(/answered/);
  await canvas(page).scrollIntoViewIfNeeded();
  const drawn = async () => joined(await recordedFrame(page));
  const size = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  await expect.poll(async () => (await recordedFrame(page)).width).toBeGreaterThan(0);
  // Kilitli: tuvalde yazı yok; tabloda varış ve eşit geçiş kuramı yazılmaz (kapının cevabı).
  // Bütün karenin saydamlığı tarayıcıda taranır: yoklama süresi içinde yüzbinlerce sayıyı teste taşımak yük altında yetişmiyordu.
  const painted = () =>
    canvas(page).evaluate((el) => {
      const { width, height } = el as HTMLCanvasElement;
      return (el as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, width, height).data.some((value, i) => i % 4 === 3 && value > 200);
    });
  await expect.poll(painted).toBe(true);
  expect(await drawn()).toEqual([]);
  const opening = solved({ alpha: 4, profile: 'cambered' });
  expect(await tableOf(page)).toEqual(readoutRows(opening, true).map((row) => squash(row.value)));
  expect((await tableOf(page))[0]).toBe('—');
  await expect(canvas(page)).toHaveAttribute('aria-label', /Okumalar tahminden sonra görünür\.$/);
  await expect(canvas(page)).not.toHaveAttribute('aria-label', /\d/);
  // Taşıma okunun rengi tuvalde hiç yok (çizim de kilidi tanır, yalnızca tablo değil).
  const mark = await page.locator('.legend .swatch--lift').evaluate((el) => getComputedStyle(el).backgroundColor);
  const rgb = (mark.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  expect(rgb).toHaveLength(3);
  const near = (p: Rgba, color: number[], limit: number) => p[3] > 200 && Math.hypot(p[0] - color[0]!, p[1] - color[1]!, p[2] - color[2]!) < limit;
  expect((await readPixels(page, 0, 0, size.width, size.height)).filter((p) => near(p, rgb, 30))).toEqual([]);

  // Kapı: hareket azaltılmışken gösteri açıyı doğrudan hedefine getirir.
  await predictOn(page, KANAT);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(alphaSlider(page)).toHaveValue('8');
  const end = solved({ alpha: 8, profile: 'cambered' });
  await expect.poll(drawn).toContain('L′ 771 N/m');
  expect((await drawn()).join(' ')).toContain('üstteki 17,2 ms önce');
  expect(await tableOf(page)).toEqual(readoutRows(end, false).map((row) => squash(row.value)));
  // Çizimin altındaki açıklama, çizimin kullandığı sabitlerden gelen metindir.
  const legend = await page.locator('.legend[data-sim-key] li').allTextContents();
  expect(legend.map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));

  // Kare durağandır: sürekli hareket ve duraklatma düğmesi yok.
  const still = await digestPixels(page, 0, 0, size.width, size.height);
  await page.waitForTimeout(400);
  expect(await digestPixels(page, 0, 0, size.width, size.height)).toBe(still);
  await expect(page.getByRole('button', { name: /durdur/i })).toHaveCount(0);

  // Ana etki (W5): gösteri sonunda ayraç 390 px'te en az 60 CSS piksel; çizilen ayracın iki çentiği geometrinin
  // verdiği yerde (yazı renginde), ortasının 8 px yukarısında ayraç yok.
  const l = await layoutOf(page);
  const bracket = heroGeometry(l, { alpha: 8, profile: 'cambered' }).bracket!;
  expect(Math.abs(bracket.xEarly - bracket.xLate)).toBeGreaterThanOrEqual(60);
  // Yazı rengi (`--text`), tarayıcının çözdüğü rgb olarak: çizim de onu `readTheme` ile okur.
  const ink = await page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--text)';
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return (color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  });
  expect(ink).toHaveLength(3);
  const around = async (x: number, y: number) => readPixels(page, Math.round(x) - 1, Math.round(y) - 1, 3, 3);
  for (const x of [bracket.xLate, bracket.xEarly]) expect((await around(x, bracket.y + 4)).some((p) => near(p, ink, 60)), `çentik ${x}`).toBe(true);
  // Açılışta (4°) ayraç daha kısadır, ama telefonda en az 40 CSS piksel (W5).
  const open = heroGeometry(l, { alpha: 4, profile: 'cambered' }).bracket!;
  expect(Math.abs(open.xEarly - open.xLate)).toBeGreaterThanOrEqual(40);
  expect(Math.abs(open.xEarly - open.xLate)).toBeLessThan(Math.abs(bracket.xEarly - bracket.xLate));
});
