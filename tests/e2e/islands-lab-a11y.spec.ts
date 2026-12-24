import { expect, MOBIL, test, YALNIZ_MOBIL, type Locator, type Page } from './support/test';
import { activate, CONCEPT, openGate, throatSlider } from './support/concept';
import { openDoors } from './support/doors';
import { lostSpaces } from './support/spaces';

/**
 * Kavram laboratuvarının erişilebilirliği: odak yönetimi, canlı bölgeler, kontrollere
 * bağlı açıklamalar, dokunma hedefleri ve kilit iletisinin konumu.
 */

const option = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const heights = (targets: Locator) =>
  targets.evaluateAll((elements) => elements.map((el) => Math.round(el.getBoundingClientRect().height)));

test.beforeEach(async ({ page }) => {
  // Gösteri animasyonu bu testlerin konusu değil; değerler kararlı kalsın.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('tahmin klavyeyle seçilince odak seçilen düğmede kalır; kapı ikinci kez cevaplanamaz', async ({ page }) => {
  await page.goto(CONCEPT);
  // Cevaptan sonra düğmenin adına "(doğru cevap)" eklenir; bu yüzden tam adla değil kapı içinde aranır.
  const gate = page.locator('.gate');
  const chosen = gate.getByRole('button', { name: 'Azalır' });
  await activate(page, chosen);
  await expect(page.locator('.gate.answered')).toBeVisible();
  await expect(chosen).toBeFocused();
  await expect(chosen).toHaveAttribute('aria-pressed', 'true');
  await expect(chosen).toHaveAttribute('aria-disabled', 'true');

  const other = gate.getByRole('button', { name: 'Artar' });
  await activate(page, other);
  await expect(other).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('Doğru tahmin.')).toBeVisible();
});

test('görev sorusu: odak cevapta kalır, geri bildirim baştan beri var olan canlı bölgeye yazılır', async ({ page }) => {
  await openGate(page);
  const ask = page.locator('.ask');
  const region = ask.locator('[aria-live="polite"]');
  await expect(region).toHaveCount(1);
  await expect(region).toBeEmpty();

  const wrong = ask.getByRole('button', { name: '2 katına' });
  await activate(page, wrong);
  await expect(wrong).toBeFocused();
  await expect(wrong).toHaveAttribute('aria-pressed', 'true');
  await expect(region).toContainText('Yanlış. Kesit alanı çapın karesiyle değişir');

  // Cevap verildikten sonra başka bir seçenek cevabı değiştirmez.
  const right = ask.getByRole('button', { name: '4 katına' });
  await activate(page, right);
  await expect(right).toHaveAttribute('aria-pressed', 'false');
  await expect(wrong).toHaveAttribute('aria-pressed', 'true');
});

test('kaydırıcı değeri canlı bölge değildir; değeri aria-valuetext taşır', async ({ page }) => {
  await openGate(page);
  const controls = page.locator('.controls');
  await expect(controls.locator('output, [role="status"], [aria-live]')).toHaveCount(0);

  await throatSlider(page).fill('12.5');
  // Adın içindeki alt simge işaretlemedir; ekran okuyucu "alt çizgi" ya da özel bir karakter değil "A2" duyar.
  await expect(throatSlider(page)).toHaveAccessibleName('Boğaz kesit alanı A2');
  await expect(controls.locator('label sub').first()).toHaveText('2');
  await expect(throatSlider(page)).toHaveAttribute('aria-valuetext', /^12,5\scm²$/);
  // Görünen değer yerinde durur, yalnızca ekran okuyucuya ikinci kez okunmaz.
  const shown = controls.locator('label .value').first();
  await expect(shown).toHaveText('12,5 cm²');
  await expect(shown).toHaveAttribute('aria-hidden', 'true');

  // Alt simge satırı yükseltmez: etiket, alt simgesi düz harfe çevrilince de aynı boydadır (global.css, `sub`).
  const lines = await controls.locator('label:has(sub)').evaluateAll((labels) =>
    labels.map((label) => {
      const marked = label.getBoundingClientRect().height;
      for (const sub of label.querySelectorAll('sub')) sub.replaceWith(sub.textContent ?? '');
      return { marked, plain: label.getBoundingClientRect().height };
    }),
  );
  expect(lines.length).toBeGreaterThan(0);
  for (const { marked, plain } of lines) expect(marked).toBe(plain);

  // Yukarıdaki adı Playwright hesapladı; adla simge arasındaki boşluk tarayıcının kendi ağacında da yerindedir.
  expect(await lostSpaces(page)).toEqual([]);
  // Denetim kör değildir: boşluk metnin dışına, Svelte'in bıraktığı yorumun yanına alınınca kaybolur ve görülür.
  await controls.locator('label > span').first().evaluate((name) => (name.innerHTML = '<span>Kütle</span><!----> <span>m</span>'));
  expect(await lostSpaces(page)).toEqual(['Kütle m']);
});

test('ipuçları ve hazır ayar açıklamaları kontrollerine bağlıdır', async ({ page }) => {
  await openGate(page);
  await expect(option(page, 'Karbüratör')).toHaveAccessibleDescription(
    'Hava; girişte atmosfer basıncı. Boğazdaki vakum yakıtı emer.',
  );
  await expect(page.getByRole('group', { name: 'Akışkan' })).toHaveAccessibleDescription(/viskozite hesaba katılmaz/);

  await page.getByText('Gelişmiş', { exact: true }).click();
  await expect(page.getByLabel('Gerçek akışkan (difüzör kaybı)')).toHaveAccessibleDescription(/geri kazanılamaz/);

  // Tutamaç ekran okuyucuya kapalıdır; sürükleme ipucu herkesin kullanabildiği kaydırıcıyı da söyler.
  // Yön söylemez: kaydırıcı telefonda çizimin altında, geniş ekranda sağındadır.
  await expect(page.locator('.toolbar')).toContainText('ya da kaydırıcıyı kullan');
  await expect(page.locator('.toolbar')).not.toContainText('aşağıdaki');
});

test('telefonda laboratuvarın kontrolleri en az 44 px yüksekliğindedir', { tag: YALNIZ_MOBIL }, async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openGate(page);
  await page.getByText('Gelişmiş', { exact: true }).click();

  const targets = await heights(
    page.locator(
      '.controls input[type="range"], .controls .segment, .controls .chip, .controls .toggle, .challenges .chip, .challenges .hint-toggle',
    ),
  );
  // 3 kaydırıcı, 3 akışkan, 4 hazır ayar düğmesi, 1 anahtar, 3 soru seçeneği, 1 ipucu
  expect(targets.length).toBeGreaterThanOrEqual(15);
  expect(Math.min(...targets)).toBeGreaterThanOrEqual(44);

  // "Sıra sende" Derinleş kapısındadır; kapalı kapının içi ölçülmez.
  await openDoors(page);
  const faded = await heights(page.locator('.faded .link'));
  expect(faded.length).toBeGreaterThan(0);
  expect(Math.min(...faded)).toBeGreaterThanOrEqual(44);
});

test('akışkan seçeneklerinin yazısı düğmesinin ortasındadır', async ({ page }) => {
  await openGate(page);
  const offsets = await page.locator('.segment').evaluateAll((segments) =>
    segments.map((segment) => {
      const box = segment.getBoundingClientRect();
      const text = (segment.querySelector('span') as HTMLElement).getBoundingClientRect();
      return Math.abs(text.left - box.left - (box.right - text.right));
    }),
  );
  expect(offsets).toHaveLength(3);
  for (const offset of offsets) expect(offset).toBeLessThanOrEqual(1);
});

test('kilit iletisi kilitli simülasyonun üstünde durur ve kaydırırken ekranda kalır', { tag: MOBIL }, async ({ page }) => {
  await page.goto(CONCEPT);
  const message = page.getByText('Simülasyonu açmak için');
  await expect(message).toBeVisible();

  /** Tezgâhın üst kenarını görünüm alanında verilen yüksekliğe getirir. */
  const benchTopAt = (y: (viewport: number) => number) =>
    page
      .locator('.bench')
      .evaluate(
        (el, top) => window.scrollBy({ top: el.getBoundingClientRect().top - top, behavior: 'instant' }),
        y(page.viewportSize()?.height ?? 0),
      );
  /** İleti ekranda ve yapışkan çubukların altında kalmıyor mu? */
  const readable = () =>
    message.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + 2);
      const bottom = document.elementFromPoint(box.left + box.width / 2, box.bottom - 2);
      return el.contains(top) && el.contains(bottom);
    });

  // Öğrenci kapıyı geçip simülasyona yeni vardı: tezgâhın üstü ekranın ortasında.
  await benchTopAt((viewport) => viewport / 2);
  await expect.poll(readable).toBe(true);

  // Tezgâh bir ekrandan uzundur; ortasına inildiğinde de ileti görünür.
  await benchTopAt(() => -400);
  await expect.poll(readable).toBe(true);
});

test('formül terimleri klavyeyle de vurgulanır', async ({ page }) => {
  await openGate(page);
  const staticToggle = page.locator('button[data-hl-toggle="static"]');
  const staticTerm = page.locator('.katex [data-hl="static"]').first();
  await expect(staticToggle).toHaveAttribute('aria-pressed', 'false');

  await activate(page, staticToggle);
  await expect(staticToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(staticTerm).toHaveClass(/is-active/);

  // Başka bir terim seçilince sabitleme ona geçer; aynı düğme ikinci basışta kaldırır.
  const dynamicToggle = page.locator('button[data-hl-toggle="dynamic"]');
  await activate(page, dynamicToggle);
  await expect(staticToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(dynamicToggle).toHaveAttribute('aria-pressed', 'true');
  await activate(page, dynamicToggle);
  await expect(dynamicToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(staticTerm).not.toHaveClass(/is-active/);
});
