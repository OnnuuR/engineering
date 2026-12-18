import { expect, test } from './support/test';
import { TEMPLATE_FIXTURE } from './support/concepts';

/** Derleme çıktısının kendisine dair denetimler: formül işaretlemesi ve arama motoru yönergeleri. */

// KaTeX sürümü bütün derlemenin özelliğidir: tek fikstürün formülleri yeter.
{
  const concept = TEMPLATE_FIXTURE;
  test(`${concept.key}: formüller tek KaTeX sürümüyle üretilir: işaretleme yayımlanan stil dosyasıyla eşleşir`, async ({
    page,
    request,
  }) => {
    // İkinci bir KaTeX kopyası (ör. rehype-katex'in kendi bağımlılığı) MDX gövdesini
    // eski sınıf adlarıyla üretir; yayımlanan stil dosyası onları tanımaz, alt simge
    // ve kesirler tam boy çizilir.
    const html = await (await request.get(concept.url)).text();
    expect(html).toContain('class="katex"');
    expect(html).not.toMatch(/class="(base|strut|sizing)[ "]/);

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

test('noindex taşıyan sayfalar robots.txt ile yasaklanmaz', async ({ request }) => {
  // Yasaklanan sayfa okunmaz; okunmayan sayfanın `noindex` etiketi de görülmez
  // ve adres, içeriği olmadan dizine girebilir.
  const robots = await (await request.get('/robots.txt')).text();
  const disallowed = Array.from(robots.matchAll(/^Disallow:\s*(\S+)/gim), ([, rule = '']) => rule);

  for (const url of ['/tekrar/', '/cevrimdisi/']) {
    const html = await (await request.get(url)).text();
    expect(html, url).toMatch(/<meta name="robots" content="noindex"/);
    expect(disallowed.filter((rule) => url.startsWith(rule)), url).toEqual([]);
  }
});
