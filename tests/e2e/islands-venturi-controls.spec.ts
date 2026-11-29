import { expect, test, type Page } from '@playwright/test';
import { computeLayout, draggedAreaFraction } from '@/components/sims/venturi/renderer';
import { WIDE_TEXT } from './support/wide-text';

/**
 * Venturi görünümünün etkileşimleri: yerleşim (kontroller tuvalin altında),
 * sürükleme, duraklatma, çizim döngüsünün uyuması, vurgu sabitleme ve ekran
 * okuyucu duyuruları.
 */
const CONCEPT = '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/';
const A1_CM2 = 50;
const A2_STEP = 0.5;

const live = (page: Page, id: string) => page.locator(`[data-live="${id}"]`).first();
const throatSlider = (page: Page) => page.getByRole('slider', { name: /Boğaz kesit alanı/ });
const speedSlider = (page: Page) => page.getByRole('slider', { name: /Giriş hızı/ });
const stage = (page: Page) => page.locator('.stage');
const preset = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const a2 = async (page: Page) => Number(await throatSlider(page).inputValue());

async function openGate(page: Page): Promise<void> {
  await page.goto(CONCEPT);
  await page.getByRole('button', { name: 'Azalır', exact: true }).click();
  await expect(throatSlider(page)).toBeEnabled();
}

/**
 * Gösteri bitti. Metindeki canlı değer bunu söylemez: gösteri başlayana dek metin zaten
 * gösterinin biteceği durumu gösterir. Kaydırıcının söylenen değeri ise gösteri boyunca
 * yerinde kalır ve bittiği anda hedefe yazılır.
 */
async function demoFinished(page: Page): Promise<void> {
  await expect(throatSlider(page)).toHaveAttribute('aria-valuetext', /^20,0\scm²$/, { timeout: 10_000 });
}

/** Sayfanın istediği animasyon karelerini sayar (yalnızca sayfanın kendi betikleri). */
async function countFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = window as unknown as { __frames: number };
    state.__frames = 0;
    const original = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      state.__frames += 1;
      return original(callback);
    };
  });
}

/** `ms` süresince istenen kare sayısı. */
async function framesDuring(page: Page, ms: number): Promise<number> {
  const read = () => page.evaluate(() => (window as unknown as { __frames: number }).__frames);
  const before = await read();
  await page.waitForTimeout(ms);
  return (await read()) - before;
}

/** Tutamacın merkezi (görünüm alanı koordinatı) ve tuvalin yerleşimi. */
async function handleCentre(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator('.handle').boundingBox();
  if (!box) throw new Error('tutamaç görünmüyor');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function layoutOf(page: Page) {
  const box = await page.locator('.stage canvas').evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(box.width, box.height);
}

const snap = (fraction: number) => Math.round((fraction * A1_CM2) / A2_STEP) * A2_STEP;

/**
 * Telefonda (360x740) tuval ekranın üstüne getirilince tuvalin tamamı ve
 * iki ana kaydırıcı aynı ekrandadır: öğrenci parametreyi değiştirirken sonucu da görür.
 * Sayfa çağrıdan önce 360x740 boyutunda açılmış ve tahmin kapısı geçilmiş olmalıdır.
 */
async function expectCanvasAndSlidersTogether(page: Page): Promise<void> {
  // Sıra: tuval, kontroller, sonra açıklama ve tablo.
  const order = await page.evaluate(() => {
    const follows = (a: string, b: string) => {
      const first = document.querySelector(a);
      const second = document.querySelector(b);
      if (!first || !second) throw new Error(`${a} ya da ${b} yok`);
      return (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    };
    return [follows('.stage', '.controls'), follows('.controls', '.legend'), follows('.controls', '.readout')];
  });
  expect(order).toEqual([true, true, true]);

  // Tuval ekranın üstüne gelecek şekilde kaydır. Site başlığı telefonda yapışkan değildir ve
  // sayfayla birlikte kayar; yapışkan olduğu genişlikte tuval onun hemen altına getirilir.
  const headerBottom = await page.evaluate(() => {
    const header = document.querySelector('.site-header') as HTMLElement;
    const target = document.querySelector('.stage') as HTMLElement;
    const bar = getComputedStyle(header).position === 'sticky' ? header.getBoundingClientRect().height : 0;
    window.scrollBy({ top: target.getBoundingClientRect().top - bar - 4, behavior: 'instant' });
    return bar;
  });
  const viewport = page.viewportSize()?.height ?? 0;
  const stageBox = await stage(page).boundingBox();
  expect(stageBox?.y).toBeGreaterThanOrEqual(headerBottom);
  for (const slider of [throatSlider(page), speedSlider(page)]) {
    const box = await slider.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport);
  }
  await expect(stage(page)).toBeInViewport({ ratio: 1 });
  await expect(throatSlider(page)).toBeInViewport({ ratio: 1 });
  await expect(speedSlider(page)).toBeInViewport({ ratio: 1 });
}

test.describe('hareket azaltılmış', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('telefonda tuval ve iki ana kaydırıcı aynı anda ekrandadır', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openGate(page);
    await expectCanvasAndSlidersTogether(page);
  });

  // Aynı güvence yazı tipinden bağımsız olmalı: geniş bir sistem yazı tipi düğmeleri ve
  // etiketleri alt satıra böler. Kaydırıcılar hazır ayarlardan önce geldiği için ekranda kalır.
  test('telefonda metin genişleyince de tuval ve iki ana kaydırıcı aynı anda ekrandadır', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openGate(page);
    await page.addStyleTag({ content: WIDE_TEXT });
    await expectCanvasAndSlidersTogether(page);
  });

  test('tutamaç kenarından yakalanınca değer sıçramaz; fare duvarı bire bir izler', async ({ page }) => {
    await openGate(page);
    await preset(page, 'Venturimetre');
    await stage(page).scrollIntoViewIfNeeded();
    const layout = await layoutOf(page);
    const centre = await handleCentre(page);

    // 44 px'lik hedefin içinde, merkezden 12 px aşağıda yakala: değer değişmez.
    await page.mouse.move(centre.x, centre.y + 12);
    await page.mouse.down();
    expect(await a2(page)).toBe(12.5);

    await page.mouse.move(centre.x, centre.y + 13);
    expect(await a2(page)).toBe(snap(draggedAreaFraction(layout, 0.25, 1)));
    expect(await a2(page)).toBeGreaterThan(10);

    await page.mouse.move(centre.x, centre.y + 22);
    const expected = snap(draggedAreaFraction(layout, 0.25, 10));
    expect(await a2(page)).toBe(expected);
    await page.mouse.up();

    // Tutamaç imleç kadar ilerlemiştir (kaydırıcı adımına yuvarlama payıyla).
    const moved = (await handleCentre(page)).y - centre.y;
    expect(Math.abs(moved - 10)).toBeLessThan(1.5);
    await expect(live(page, 'a2')).toHaveText(`${expected.toLocaleString('tr-TR', { minimumFractionDigits: 1 })} cm²`);
  });

  test('dokunmatik sürükleme sıçramaz ve parmak yolunu uzatır', async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'dokunma olayları yalnızca dokunmatik projede üretilir');
    await openGate(page);
    await preset(page, 'Venturimetre');
    await stage(page).scrollIntoViewIfNeeded();
    const layout = await layoutOf(page);
    const centre = await handleCentre(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy = 0) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(centre.x), y: Math.round(centre.y) + 12 + dy }],
      });

    await touch('touchStart');
    await touch('touchMove', 1);
    // Eskiden bu hareket değeri 12,5'ten 2 cm²'ye (kavitasyona) fırlatıyordu.
    await expect.poll(() => a2(page)).toBe(snap(draggedAreaFraction(layout, 0.25, 1, 3)));
    expect(await a2(page)).toBeGreaterThanOrEqual(12);

    await touch('touchMove', 30);
    await expect.poll(() => a2(page)).toBe(snap(draggedAreaFraction(layout, 0.25, 30, 3)));
    expect(await a2(page)).toBeGreaterThan(2);
    await touch('touchEnd');
  });

  test('sabitlenen formül terimi, tablo satırının üzerinden geçince kaybolmaz', async ({ page }) => {
    await openGate(page);
    const term = page.locator('[data-hl="static"]').first();
    await term.click();
    await expect(term).toHaveClass(/is-active/);

    const row = page.locator('tr.row-dynamic');
    await row.hover();
    await expect(row).toHaveClass(/active/);
    await expect(term).not.toHaveClass(/is-active/);

    await page.locator('.readout caption').evaluate((el) => el.scrollIntoView());
    await page.mouse.move(2, 2);
    await expect(row).not.toHaveClass(/active/);
    await expect(term).toHaveClass(/is-active/);

    // İkinci dokunuş sabitlemeyi gerçekten kaldırır.
    await term.click();
    await page.mouse.move(2, 2);
    await expect(term).not.toHaveClass(/is-active/);
  });

  test('uyarılar canlı bölge değildir; gecikmeli özete eklenir', async ({ page }) => {
    await openGate(page);
    await preset(page, 'Düz boru');
    const status = page.locator('.view > [role="status"]');
    // Açılıştaki durum duyurulmaz; özet, öğrencinin yaptığı bir değişiklikten sonra okunur.
    await throatSlider(page).fill('25');
    await expect(status).toContainText('Boğazda hız 4,00 m/s');
    await expect(page.locator('.alerts')).toHaveCount(0);
    await expect(status).not.toContainText('Uyarı');

    await throatSlider(page).fill('9');
    await expect(page.locator('.alerts')).toBeVisible();
    expect(await page.locator('.view [aria-live]').count()).toBe(0);
    await expect(status).toContainText('Boğazda vakum var.');

    await throatSlider(page).fill('5');
    await expect(status).toContainText('Uyarı: kavitasyon, model geçerli değil.');
  });

  test('tuval kendi başına bir resimdir; etiketi durumu anlatır, tutamaç resmin içinde değildir', async ({ page }) => {
    await openGate(page);
    await stage(page).scrollIntoViewIfNeeded(); // gösteri, çizim ekrana girince oynar
    await expect(page.getByRole('img', { name: /^Venturi borusu: .*boğazda hızlanır/ })).toBeVisible();
    await expect(stage(page)).not.toHaveAttribute('role');
    await expect(page.locator('[role="img"] button, [role="img"] [tabindex]')).toHaveCount(0);

    await preset(page, 'Düz boru');
    await expect(page.getByRole('img', { name: /^Düz boru: daralma yok/ })).toBeVisible();
    // Hareket azaltılmışken duraklatılacak bir animasyon yoktur.
    await expect(page.getByRole('button', { name: /Akışı/ })).toHaveCount(0);
  });

  test('akışkan seçiminin altında modelin sınırı yazar; kayıp anahtarı difüzör kaybıdır', async ({ page }) => {
    await openGate(page);
    await expect(page.getByText('Bu modelde viskozite hesaba katılmaz')).toBeVisible();
    await page.getByText('Gelişmiş', { exact: true }).click();
    await expect(page.getByLabel('Gerçek akışkan (difüzör kaybı)')).toBeVisible();
  });

  test('Ma > 0,3 iken boğaz basıncı tabloda şüpheli diye işaretlenir', async ({ page }) => {
    await openGate(page);
    await page.locator('label.segment', { hasText: 'Hava' }).click();
    await speedSlider(page).fill('6');
    await throatSlider(page).fill('2');
    await expect(page.getByText(/^Ma = 0,44 > 0,3\./)).toBeVisible();
    await expect(page.locator('td.doubtful')).toHaveCount(1);
    await expect(page.locator('td.doubtful')).toContainText('güvenilir değil');
    await expect(page.locator('td.invalid')).toHaveCount(0);
  });

  test('kayıp çıkış basıncını da geçerlilik sınırının altına indirirse o değer de geçersiz işaretlenir', async ({ page }) => {
    await openGate(page);
    await speedSlider(page).fill('6');
    await throatSlider(page).fill('2');
    // Kayıpsız: yalnızca boğaz sınırın altındadır, çıkış giriş basıncına döner.
    await expect(page.locator('td.invalid')).toHaveCount(1);

    await page.getByText('Gelişmiş', { exact: true }).click();
    await page.getByLabel('Gerçek akışkan (difüzör kaybı)').check();
    // Kayıp, modelin boğazda verdiği (gerçek olmayan) düşüşün %10'udur; çıkışı da buhar basıncının altına iter.
    const cells = page.locator('tr.row-static td');
    await expect(cells.nth(0)).not.toHaveClass(/invalid/);
    await expect(cells.nth(1)).toHaveClass(/invalid/);
    await expect(cells.nth(2)).toHaveClass(/invalid/);
    await expect(cells.nth(2)).toContainText('(model geçersiz)');
  });

  test('boşta çizim döngüsü uyur; piksel oranı değişince tuval yeniden çizilir', async ({ page }) => {
    await countFrames(page);
    // Başsız tarayıcıda piksel oranı gerçekten değiştirilemiyor (öykünme, ortam sorgusu olayını
    // üretmiyor); bu yüzden görünümün dinlediği sorgular yakalanır ve olay elle gönderilir.
    await page.addInitScript(() => {
      const queries: MediaQueryList[] = [];
      (window as unknown as { __resolutionQueries: MediaQueryList[] }).__resolutionQueries = queries;
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query) => {
        const list = original(query);
        if (query.includes('resolution')) queries.push(list);
        return list;
      };
    });
    await openGate(page);
    await stage(page).scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    expect(await framesDuring(page, 600)).toBeLessThanOrEqual(1);

    // Parametre değişince bir kare çizilir, sonra yine uyur.
    await throatSlider(page).fill('15');
    await page.waitForTimeout(400);
    expect(await framesDuring(page, 600)).toBeLessThanOrEqual(1);

    // Pencere başka bir ekrana taşınmış gibi: oran değişir, yerleşim genişliği değişmez.
    const canvas = page.locator('.stage canvas');
    const ratio = () => canvas.evaluate((el) => (el as HTMLCanvasElement).width / el.clientWidth);
    const next = (await ratio()) === 1 ? 2 : 1;
    await page.evaluate((dpr) => {
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => dpr });
      const { __resolutionQueries: queries } = window as unknown as { __resolutionQueries: MediaQueryList[] };
      for (const query of [...queries]) query.dispatchEvent(new Event('change'));
    }, next);
    await expect.poll(ratio).toBe(next);
  });
});

test.describe('animasyonlu', () => {
  test('kilitliyken ve ekran dışındayken kare istenmez; görününce akış sürer', async ({ page }) => {
    await countFrames(page);
    await page.goto(CONCEPT);
    // Görünüm tembel yüklenir ve ekrana girince çizer; kilitli tuval ilk karesini çizene dek bekle
    // (çizilmemiş tuvalin yüksekliği tarayıcı varsayılanı olan 150'dir).
    await stage(page).scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('.stage canvas').evaluate((el) => (el as HTMLCanvasElement).height)).toBeGreaterThan(150);
    await page.waitForTimeout(300);
    expect(await framesDuring(page, 600)).toBeLessThanOrEqual(1);

    await page.getByRole('button', { name: 'Azalır', exact: true }).click();
    await stage(page).scrollIntoViewIfNeeded(); // gösteri, çizim ekrana girince oynar
    await demoFinished(page);
    await page.waitForTimeout(300);
    expect(await framesDuring(page, 600)).toBeGreaterThan(10);

    await page.locator('footer').last().scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    expect(await framesDuring(page, 600)).toBeLessThanOrEqual(1);

    await stage(page).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    expect(await framesDuring(page, 600)).toBeGreaterThan(10);
  });

  test('telefonda duraklatma düğmesi görünürken de tuval ve iki ana kaydırıcı aynı ekrandadır', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openGate(page);
    await stage(page).scrollIntoViewIfNeeded(); // gösteri, çizim ekrana girince oynar
    await demoFinished(page);
    // Animasyon açıkken tuval ile kontrollerin arasına duraklatma düğmesinin satırı girer.
    await expect(page.getByRole('button', { name: 'Akışı duraklat' })).toBeVisible();
    await expectCanvasAndSlidersTogether(page);
  });

  test('akış duraklatılıp sürdürülebilir', async ({ page }) => {
    await countFrames(page);
    await openGate(page);
    await stage(page).scrollIntoViewIfNeeded(); // gösteri, çizim ekrana girince oynar
    await demoFinished(page);

    const pause = page.getByRole('button', { name: 'Akışı duraklat' });
    await expect(pause).toBeVisible();
    await page.waitForTimeout(300);
    expect(await framesDuring(page, 600)).toBeGreaterThan(10);

    await pause.click();
    const resume = page.getByRole('button', { name: 'Akışı sürdür' });
    await expect(resume).toBeVisible();
    await expect(resume).toBeFocused();
    await page.waitForTimeout(400);
    expect(await framesDuring(page, 600)).toBeLessThanOrEqual(1);

    // Duraklatılmışken de parametre değişikliği çizime yansır (tek kare).
    await throatSlider(page).fill('12.5');
    await expect(live(page, 'v2')).toHaveText('8,00 m/s');

    await resume.click();
    await expect(pause).toBeVisible();
    await page.waitForTimeout(300);
    expect(await framesDuring(page, 600)).toBeGreaterThan(10);
  });
});
