import { expect, test as base } from '@playwright/test';

/**
 * Bütün spec dosyaları `test` ile `expect`i buradan alır. Sayfada yakalanmamış bir hata
 * (bir adada fırlayan istisna, sahipsiz kalan reddedilmiş söz) arayüzde çoğu zaman iz bırakmaz:
 * tek tek bakılan öğeler yerinde durur ve test yeşil kalır. Burada her testin sonunda
 * toplanan hatalar denetlenir; hata varsa test düşer.
 */
export const test = base.extend<{ failOnPageError: void }>({
  failOnPageError: [
    async ({ context }, use) => {
      const errors: string[] = [];
      // Bağlamdaki her sayfa: testin sonradan açtığı ikinci sekme de dahildir.
      context.on('weberror', (webError) => errors.push(webError.error().message));
      await use();
      expect(errors, 'sayfada yakalanmamış hata').toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Cihaz kuralı (`playwright.config.ts`): etiketsiz test yalnızca `masaustu` projesinde koşar.
 * Telefonda koşmak, sonucu telefona bağlı olan testlere ayrılmıştır: piksel oranına (tuvalin
 * arka belleği), dokunmaya, telefonun varsayılan görünüm alanına (yükseklik, genişlik, kaydırma),
 * telefondaki site başlığına ya da mobil kullanıcı aracısına. Görünüm alanını kendisi ayarlayan,
 * yalnızca klavyeyi, ARIA'yı, depoyu, saati, metni ya da işaretlemeyi sınayan test etiket almaz:
 * telefonda ikinci kez koşması başka bir şey sınamaz.
 *
 * `MOBIL`: iki projede de koşar (sonuç hem masaüstüne hem telefona bağlıdır).
 */
export const MOBIL = '@mobil';

/**
 * `YALNIZ_MOBIL`: yalnızca `mobil` projesinde koşar. Telefon düzenini 360 px gibi dar bir genişlikte
 * sınayan ya da dokunma olayı üreten testlere konur; masaüstünde aynı genişliği zorlamak gerçekçi
 * olmayan bir ikinci koşudur, dokunma olayı ise masaüstünde hiç üretilmez.
 */
export const YALNIZ_MOBIL = '@yalniz-mobil';

export { expect };
export type { Locator, Page } from '@playwright/test';
