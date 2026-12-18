import { expect, test } from './support/test';
import { TEMPLATE_FIXTURE } from './support/concepts';

/**
 * Formül işaretlemesinin tarayıcıdaki karşılığı. Derleme çıktısının kendisi (eski KaTeX sınıf adları,
 * arama motoru yönergeleri) tests/build/dist.test.ts içinde, her sayfada sınanır.
 */

// KaTeX sürümü bütün derlemenin özelliğidir: tek fikstürün formülleri yeter.
{
  const concept = TEMPLATE_FIXTURE;
  test(`${concept.key}: formüller tek KaTeX sürümüyle üretilir: işaretleme yayımlanan stil dosyasıyla eşleşir`, async ({
    page,
  }) => {
    // İkinci bir KaTeX kopyası (ör. rehype-katex'in kendi bağımlılığı) MDX gövdesini
    // eski sınıf adlarıyla üretir; yayımlanan stil dosyası onları tanımaz, alt simge
    // ve kesirler tam boy çizilir. Eski sınıf adları derlenmiş HTML'de, her sayfada aranır
    // (tests/build/dist.test.ts); burada stilin gerçekten uygulandığı sınanır.
    // Sınıf adından bağımsız ölçüt: her formülün satır kutusu stil almış olmalı.
    await page.goto(concept.url);
    const unstyled = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.katex-html > span'))
        .filter((box) => getComputedStyle(box).display !== 'inline-block')
        .map((box) => `#${box.closest('section')?.id}: ${box.textContent}`),
    );
    expect(unstyled).toEqual([]);
  });
}
