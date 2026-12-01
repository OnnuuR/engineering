import { expect, test, type Page } from './support/test';
import { CONCEPT, live, openGate, throatSlider } from './support/concept';
import { BERNOULLI, CONCEPTS, HIDROSTATIK } from './support/concepts';

/**
 * Kavram sayfasının uçtan uca duman testi: derlenmiş siteye karşı çalışır.
 * Birim testleri fiziği ve içerik kurallarını sınar; bu test parçaların
 * tarayıcıda birbirine gerçekten bağlandığını sınar (adalar arası paylaşılan
 * durum, kalıcılık, tekrar kuyruğu).
 */

/** Kilitliyken simülasyon erişilebilirlik ağacında yoktur; bu yüzden rol ile değil CSS ile bulunur. */
const lockedBench = (page: Page) => page.locator('.bench-inner[inert]');

test.beforeEach(async ({ page }) => {
  // Kavram başına gösteri animasyonunu beklememek için hareketi azalt: değer doğrudan hedefe atlar.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('sayfa JavaScript beklemeden okunur: başlık, formül ve canlı değerler HTML içinde', async ({ request }) => {
  const html = await (await request.get(CONCEPT)).text();
  expect(html).toContain('<h1');
  expect(html).toContain('Bernoulli Denklemi');
  expect(html).toContain('class="katex"');
  // Canlı değerler derleme anında gösterinin bittiği durumla yazılır (A₂ = 20 cm²: v₂ = 2,5 × 2 m/s).
  // Varsayılan düz boruda giriş ve boğaz aynı sayıyı gösterirdi; anlatım ise daralan boruyu anlatır.
  expect(html).toMatch(/data-live="v2">5,00 m\/s</);
  expect(html).toContain('application/ld+json');
});

test('ikinci kavram sayfası da JavaScript beklemeden okunur; canlı değerler gösterinin bittiği durumdadır', async ({ request }) => {
  const html = await (await request.get(HIDROSTATIK.url)).text();
  expect(html).toContain('<h1');
  expect(html).toContain(HIDROSTATIK.title);
  expect(html).toContain('class="katex"');
  // Üst bölüm 0,2 m²'lik boruyken: 3 ton su tabanı ağırlığının 4 katıyla iter. Varsayılan dik
  // çeperli depoda kuvvet ile ağırlık aynı sayıyı gösterirdi; anlatım ise paradoksu anlatır.
  expect(html).toMatch(/data-live="weight">29,43\skN</);
  expect(html).toMatch(/data-live="force">117,72\skN</);
  expect(html).toMatch(/data-live="forceRatio">4,00</);
  expect(html).toContain('application/ld+json');
});

test('simülasyon tahmin yapılmadan açılmaz; tahmin sonrası gösteri boğazı daraltır', async ({ page }) => {
  await page.goto(CONCEPT);
  await expect(page.getByText('Simülasyonu açmak için')).toBeVisible();
  await expect(lockedBench(page)).toHaveAttribute('aria-hidden', 'true');
  await expect(lockedBench(page).locator('input[type="range"]').first()).toBeDisabled();
  // Kilitli simülasyon ekran okuyucuya ve klavyeye kapalıdır.
  await expect(throatSlider(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Artar', exact: true }).click();
  await expect(page.getByText('Yaygın bir tahmin, ama yanlış.')).toBeVisible();
  await expect(lockedBench(page)).toHaveCount(0);
  await expect(throatSlider(page)).toBeEnabled();

  // Gösteri, çizim ekrana girince oynar: A2 50 -> 20 cm² (alan oranı 2,5): hız 2,5 kat, basınç 10,5 kPa düşer.
  await page.locator('.stage').scrollIntoViewIfNeeded();
  await expect(live(page, 'v2')).toHaveText('5,00 m/s');
  await expect(live(page, 'p2')).toHaveText('39,5 kPa');
  await expect(live(page, 'total')).toHaveText('52,0 kPa');
});

test('kaydırıcı, metindeki canlı değerleri ve çözümlü örneği birlikte günceller', async ({ page }) => {
  await openGate(page);
  await throatSlider(page).fill('10');
  await expect(live(page, 'v2')).toHaveText('10,00 m/s');
  await expect(live(page, 'areaRatio')).toHaveText('5,00');
  // Aynı büyüklük sayfanın her yerinde aynı değeri gösterir
  for (const node of await page.locator('[data-live="v2"]').all()) await expect(node).toHaveText('10,00 m/s');
});

test('hazır ayar, akışkanla birlikte verilen giriş basıncını korur (karbüratör)', async ({ page }) => {
  await openGate(page);
  await page.locator('[data-application="karburator"] button').click();
  await expect(live(page, 'v2')).toHaveText('40,00 m/s');
  // Kart "Gelişmiş" altındaki giriş basıncını açılıştakinden ayırır: değer görünsün diye bölüm açılır.
  await expect(page.locator('.controls details')).toHaveAttribute('open', '');
  await expect(live(page, 'p2')).toHaveText('−950 Pa');
  await expect(page.getByText('Vakum.')).toBeVisible();
});

test('görevler öğrenci simülasyonu kendisi oynatınca tamamlanır ve kalıcıdır', async ({ page }) => {
  await openGate(page);
  const counter = page.locator('.challenges header .tag');
  await expect(counter).toHaveText('0 / 3');

  await throatSlider(page).fill('9'); // p2 < 0
  await expect(counter).toHaveText('1 / 3');
  await expect(page.locator('[data-application="karburator"]')).toHaveClass(/is-unlocked/);

  await page.getByRole('button', { name: '2 katına' }).click(); // yanlış tahmin; görev yine de açılır
  await throatSlider(page).fill('12.5'); // d2/d1 = 0,50
  await expect(counter).toHaveText('2 / 3');

  await throatSlider(page).fill('5'); // su, kavitasyon
  await expect(counter).toHaveText('3 / 3');
  await expect(page.getByText('Kavitasyon.', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.locator('.gate.answered')).toBeVisible();
  await expect(page.locator('.challenges header .tag')).toHaveText('3 / 3');
});

test('sıra sende: cevaplar fizik modelinden gelir, ondalık virgül kabul edilir', async ({ page }) => {
  await page.goto(CONCEPT);
  const faded = page.locator('.faded');
  const inputs = faded.locator('input');
  await faded.scrollIntoViewIfNeeded();
  await expect(inputs.first()).toBeEnabled();

  await inputs.nth(0).fill('24'); // kaydırıcı sınırına kırpılmış yanlış değer
  await inputs.nth(0).press('Enter');
  await expect(faded.getByText('Tutmadı.')).toBeVisible();
  await inputs.nth(0).fill('40');
  await inputs.nth(0).press('Enter');

  await inputs.nth(1).fill('dokuz yüz');
  await inputs.nth(1).press('Enter');
  await expect(faded.getByText('Bir sayı yaz')).toBeVisible();
  await inputs.nth(1).fill('900');
  await inputs.nth(1).press('Enter');

  await inputs.nth(2).fill('0,117');
  await inputs.nth(2).press('Enter');
  await expect(faded.locator('header .tag')).toHaveText('3 / 3');
});

test('quiz sonucu, tekrar kuyruğuna kayıt ve tekrar oturumu', async ({ page }) => {
  await openGate(page);
  await throatSlider(page).fill('10'); // A1/A2 = 5 -> dinamik basınç oranı 25

  const quiz = page.locator('.quiz');
  await quiz.getByRole('button', { name: /Azalır; çünkü/ }).click();
  const numeric = quiz.locator('input[type="text"]');
  await numeric.nth(0).fill('25');
  await numeric.nth(0).press('Enter');
  await numeric.nth(1).fill('4');
  await numeric.nth(1).press('Enter');
  await quiz.getByRole('button', { name: /Doğrudur; Bernoulli/ }).click(); // yanılgı
  await expect(quiz.getByText('Yaygın yanılgı: Eşit geçiş süresi')).toBeVisible();
  await quiz.getByRole('button', { name: 'Sıkıştırılamaz akış', exact: true }).click();
  await quiz.getByRole('button', { name: /Giriş ile boğaz arasındaki/ }).click();
  await expect(quiz.locator('.result h3')).toHaveText('5 / 6 doğru');

  await quiz.getByRole('button', { name: 'Tekrar kuyruğuna ekle' }).click();
  await expect(quiz.getByText('Kartlar tekrar kuyruğunda.')).toBeVisible();

  // Yeni kartın ilk tekrarı kayıttan yaklaşık 20 saat sonradır; öğrenci ertesi gün döner.
  await page.clock.install({ time: Date.now() + 24 * 60 * 60_000 });
  await page.goto('/tekrar/');
  await expect(page.getByText(`Sırada ${BERNOULLI.flashcards} kart var`)).toBeVisible();
  await page.getByRole('button', { name: 'Cevabı göster' }).click();
  await page.getByRole('button', { name: /^İyi/ }).click();
  await expect(page.getByText(`Sırada ${BERNOULLI.flashcards - 1} kart var`)).toBeVisible();

  // Kayıt kalıcıdır: sayfa yenilenince çalışılan kart sıraya geri dönmez.
  await page.reload();
  await expect(page.getByText(`Sırada ${BERNOULLI.flashcards - 1} kart var`)).toBeVisible();
});

test('tekrar kuyruğu boşken ilk kavrama yönlendirir', async ({ page }) => {
  await page.goto('/tekrar/');
  await expect(page.getByRole('heading', { name: 'Henüz kart eklemedin' })).toBeVisible();
  await page.getByRole('link', { name: 'İlk kavrama git' }).click();
  // Öğrenme sırasındaki ilk kavram.
  await expect(page).toHaveURL(new RegExp(`${CONCEPTS[0].url}$`));
});

test('gezinme: ana sayfa -> disiplin -> ders -> kavram', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Tüm dersler' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Makine Mühendisliği' })).toBeVisible();
  await page.getByRole('link', { name: 'Akışkanlar Mekaniği' }).click();
  await page.getByRole('link', { name: 'Bernoulli Denklemi', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Bernoulli Denklemi' })).toBeVisible();
});

test('servis çalışanı kurulur ve sayfa çevrim dışı açılır', async ({ page, context }) => {
  await page.goto(CONCEPT);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // İlk yüklemede sayfayı henüz servis çalışanı denetlemiyor olabilir; yenileyince denetler.
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.goto('/makine/');
  await expect(page.getByRole('heading', { level: 1, name: 'Makine Mühendisliği' })).toBeVisible();
  await page.goto(CONCEPT);
  await expect(page.getByRole('heading', { level: 1, name: 'Bernoulli Denklemi' })).toBeVisible();
  await context.setOffline(false);
});
