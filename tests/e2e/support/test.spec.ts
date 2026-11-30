import { expect, test } from './test';

/**
 * Ortak `test`in kendi güvencesi: sayfada yakalanmamış hata olan test düşer. Bu güvence
 * sessizce bozulursa (olay adı değişir, kayıt silinir) hiçbir spec kırılmaz; hata yakalama
 * yalnızca yok olur.
 */
test('sayfada yakalanmamış istisna testi düşürür', async ({ page }) => {
  // Beklenen sonuç başarısızlıktır: gövde geçer, testi ortak denetim düşürür.
  test.fail();
  await page.goto('/cevrimdisi/');
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('deneme hatası');
    }, 0);
  });
  await expect(page.locator('h1')).toBeVisible();
  await page.waitForTimeout(100);
});

test('sahipsiz kalan reddedilmiş söz de testi düşürür', async ({ page }) => {
  test.fail();
  await page.goto('/cevrimdisi/');
  await page.evaluate(() => {
    void Promise.reject(new Error('deneme reddi'));
  });
  await page.waitForTimeout(100);
});

test('hatasız sayfa ve sayfanın kendi yakaladığı hata testi düşürmez', async ({ page }) => {
  await page.goto('/cevrimdisi/');
  await page.evaluate(() => {
    try {
      throw new Error('yakalanan hata');
    } catch (error) {
      console.error(error);
    }
  });
  await expect(page.locator('h1')).toBeVisible();
});
