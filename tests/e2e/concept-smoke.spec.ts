import { expect, test, YALNIZ_MOBIL } from './support/test';
import {
  demoFinishedOn,
  expectBenchOnOneScreenOf,
  finishQuizOf,
  FIXTURES,
  islandsSettled,
  predictOn,
} from './support/concepts';

/**
 * Telefonda kavram sayfasının duman testi: her ada Pixel 7 profiliyle (mobil kullanıcı aracısı,
 * dokunmatik ekran, piksel oranı 2,625) canlanır ve öğrencinin ana yolu sonuna dek yürünür.
 * Sayfada yakalanmamış bir hata testi düşürür (`support/test.ts`).
 *
 * Yakaladıkları: telefondan uzun bir çizim alanı (gösteri, alanın en az %60'ı görünmeden
 * başlamaz ve hiç bitmez), sayfaya göre uzayan bir görev satırı ya da kontrol yüzünden ekrandan
 * itilen kaydırıcılar, yalnızca mobil profilde fırlayan bir istisna.
 *
 * Masaüstündeki ayrıntılı testler aynı adımları tek tek sınar; burada sınanan, telefonda
 * birlikte çalışmalarıdır. FIXTURES üzerinde döner: yeni sayfa bu dosyaya test eklemez.
 */
test.describe('telefonda kavram sayfası', { tag: YALNIZ_MOBIL }, () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const concept of FIXTURES) {
    test(`${concept.key}: kapı, gösteri, tek ekranda tezgâh ve quiz telefonda çalışır`, async ({ page }) => {
      await page.goto(concept.url);
      await islandsSettled(page);

      await predictOn(page, concept);
      // Gösteri, çizim alanı ekrana girince oynar; telefonda oynayıp bitmesi alanın ekrana sığmasına bağlıdır.
      await page.locator('[data-sim-stage]').scrollIntoViewIfNeeded();
      await demoFinishedOn(page, concept);

      await expectBenchOnOneScreenOf(page, concept);

      await finishQuizOf(page, concept);
      await expect(page.locator('.quiz .enroll button')).toBeVisible();
    });
  }
});
