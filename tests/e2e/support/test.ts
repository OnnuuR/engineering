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
 * Yalnızca masaüstü projesinde koşan testlerin etiketi (`playwright.config.ts`, `mobil` projesinin
 * `grepInvert`i). Yalnızca durağan metni ya da işaretlemeyi sınayan ve görünüm alanından, dokunmadan
 * ve cihazdan (kullanıcı aracısı, piksel oranı) bağımsız olduğu doğrulanan testlere konur: telefonda
 * ikinci kez koşmaları başka bir şey sınamaz.
 */
export const DEVICE_INDEPENDENT = '@cihazdan-bagimsiz';

export { expect };
export type { Locator, Page } from '@playwright/test';
