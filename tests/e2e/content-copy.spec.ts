import { expect, test, type Locator, type Page } from './support/test';
import { CONCEPT, openGate, throatSlider } from './support/concept';
import { CONCEPTS } from './support/concepts';

/**
 * Kavram metninin sayfanın geri kalanıyla tutarlılığı. Metin elle yazılır ve
 * şema yalnızca biçimini denetler; burada sınanan, metnin söylediğinin sayfada
 * gerçekten öyle olmasıdır: giriş cümlesi tahmin sorusunu boşa çıkarmaz, adı
 * anılan kontrol söylenen yerdedir, modelin tablosu metindeki iddiayı doğrular.
 */

/** Etiketin parantez içindeki açıklaması değişebilir; metin kontrolü yalnızca adıyla anar. */
const lossSwitch = (page: Page) => page.getByLabel('Gerçek akışkan');
const advanced = (page: Page) => page.getByText('Gelişmiş', { exact: true });
const cells = (page: Page, row: 'static' | 'total') => page.locator(`tr.row-${row} td`);

/** "49,0 kPa" -> 49. Karşılaştırılan hücreler aynı satırdadır ve aynı birimle yazılır. */
async function numberIn(cell: Locator): Promise<number> {
  const text = await cell.innerText();
  const value = Number(text.replace('−', '-').replace(/[^\d,-]/g, '').replace(',', '.'));
  if (!Number.isFinite(value)) throw new Error(`sayı okunamadı: "${text}"`);
  return value;
}

test.beforeEach(async ({ page }) => {
  // Gösteri animasyonu beklenmesin: değer doğrudan hedefe atlar.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const concept of CONCEPTS) {
  test(`${concept.key}: giriş cümlesi tahmin sorusunun cevabını önceden söylemez`, async ({ page }) => {
    await page.goto(concept.url);
    const lede = (await page.locator('.lede').innerText()).toLocaleLowerCase('tr');

    // Kapının seçeneklerindeki cevap sözcükleri. Cevabı okuyan öğrenci tahmin etmez,
    // tekrar eder; gösteriyi akılda tutan şaşkınlık da oluşmaz.
    expect(concept.lede.forbidden.length).toBeGreaterThan(0);
    for (const verdict of concept.lede.forbidden) expect(lede, verdict).not.toContain(verdict);
    // Cümle yine de soruyu kurar ve cevabı kapıya bırakır.
    expect(lede).toContain(concept.lede.asks);
  });
}

test('metnin andığı kontroller simülasyonda o adla ve söylenen yerde durur', async ({ page }) => {
  await openGate(page);

  // Kayıp anahtarı kapalı duran "Gelişmiş" bölümündedir; yerini söylemeyen cümle,
  // ekranda olmayan bir kontrolü aratır.
  await expect(lossSwitch(page)).toBeHidden();
  for (const where of ['#aciklama', '#turetim .breaks']) {
    await expect(page.locator(where), where).toContainText('"Gelişmiş" altındaki "Gerçek akışkan" anahtarı');
  }
  await advanced(page).click();
  await expect(lossSwitch(page)).toBeVisible();

  // "Nerede bozulur?" hazır ayarı adıyla anar ve göreceğin uyarıyı söyler.
  await expect(page.locator('#turetim .breaks')).toContainText('"Hızlı hava" hazır ayarını seç');
  await page.getByRole('button', { name: 'Hızlı hava', exact: true }).click();
  await expect(page.getByText(/^Ma = 0,44 > 0,3\./)).toBeVisible();
});

test('toplam basıncın korunumu koşuluyla söylenir; tablo iki durumda da metni doğrular', async ({ page }) => {
  await openGate(page);
  await throatSlider(page).fill('12.5');

  // Korunum koşulsuz bir cümle olarak durursa, kayıp açıkken tablodaki çıkış toplamıyla çelişir.
  const prose = await page.locator('#aciklama').innerText();
  expect(prose).not.toMatch(/\. Toplam değişmez/);
  expect(prose).toContain('Sürtünmesiz akışta toplam değişmez');
  // Pompa ya da deponun sağladığı fark kayıpları karşılar. "Akışı borunun iki ucu arasındaki
  // basınç farkı sağlar" cümlesi, giriş ile çıkışı eşit gösteren aşağıdaki tabloyla çelişirdi.
  expect(prose).not.toContain('borunun iki ucu arasındaki basınç farkıdır');
  expect(prose).toContain('giriş ve çıkış basıncı eşittir');

  // Kayıp kapalı: "giriş ve çıkış basıncı eşittir", toplam üç kesitte aynıdır.
  await expect(cells(page, 'static').nth(1)).toHaveText(/^20,0\skPa$/);
  expect(await numberIn(cells(page, 'static').nth(2))).toBe(await numberIn(cells(page, 'static').nth(0)));
  const total = await numberIn(cells(page, 'total').nth(0));
  expect(await numberIn(cells(page, 'total').nth(1))).toBe(total);
  expect(await numberIn(cells(page, 'total').nth(2))).toBe(total);

  // Kayıp açık: toplam, boğazdan sonra düşer; boğaza kadar değişmez.
  await advanced(page).click();
  await lossSwitch(page).check();
  await expect.poll(() => numberIn(cells(page, 'total').nth(2))).toBeLessThan(total);
  expect(await numberIn(cells(page, 'total').nth(1))).toBe(total);
  expect(await numberIn(cells(page, 'static').nth(2))).toBeLessThan(await numberIn(cells(page, 'static').nth(0)));
});

test('kavram metni TDK yazımını izler; alıntı ve uzun tamlama ilk okuyuşta doğru anlaşılır', async ({ page }) => {
  await page.goto(CONCEPT);

  // "hâl" düzeltme işaretiyle yazılır (sitenin geri kalanı: rüzgâr, kâğıt).
  await expect(page.locator('#formul')).toContainText("Aynı denklemin ρg'ye bölünmüş hâli.");
  // "akışın yarattığı akım çizgisi" diye okunmasın: yaratılan şey basınç farkıdır.
  await expect(page.locator('.application', { hasText: 'Üflenen kâğıt şeridi' })).toContainText(
    'eğri yüzeyi izleyen akışın (Coanda etkisi) akım çizgilerine dik yönde yarattığı basınç farkıdır.',
  );

  // Alıntılanan tam cümle büyük harfle başlar, noktası tırnağın içindedir; hızlanan sudur
  // ("aynı debiyle geçebilmek için"), boru değil.
  await page.getByRole('button', { name: 'Artar', exact: true }).click();
  await expect(page.locator('.gate')).toContainText(
    'Sezgi böyle der: "Sıkışan akışkanın basıncı artar." Oysa su pratikte sıkışmaz; dar yerden aynı debiyle geçebilmek için hızlanmak zorundadır.',
  );
});

test('İngilizce kaynak başlıkları dil etiketi taşır; Türkçe açıklama başlığın içinde kalmaz', async ({ page }) => {
  await page.goto(CONCEPT);

  // Etiketsiz İngilizce başlığı ekran okuyucu Türkçe ses kurallarıyla okur. Başlığa
  // karışan Türkçe açıklama ise etiketi imkânsız kılar: parça hangi dilde okunsa yanlış olur.
  const white = page.locator('article footer li', { hasText: 'White, F. M.' });
  await expect(white.locator('[lang="en"]')).toHaveText(/Chapter 3: Integral Relations for a Control Volume\.$/);

  const cambridge = page.locator('#yanilgilar a[href*="cam.ac.uk"]');
  await expect(cambridge).toHaveAttribute('lang', 'en');
  await expect(cambridge).toHaveText('University of Cambridge (2012). How wings really work.');

  // Türkçe açıklama kaybolmaz: bağlantının dışında, dil etiketi taşımayan metinde durur.
  const sources = cambridge.locator('xpath=..');
  await expect(sources).toContainText('How wings really work. (kesikli dumanlı rüzgâr tüneli videosu)');
  await expect(page.locator('article footer li', { hasText: 'ISO 5167-4' })).toHaveText(
    'ISO 5167-4: Venturi tüpleri (kalıcı basınç kaybı aralığı için)',
  );
  await expect(page.locator('[lang="en"]', { hasText: /rüzgâr tüneli|kalıcı basınç kaybı/ })).toHaveCount(0);
});
