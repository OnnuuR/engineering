import path from 'node:path';

/**
 * Derleme çıktısında hiçbir belgenin kullanamayacağı yazı tipi dosyalarını bulur;
 * servis çalışanı bunları ön-önbelleğe almaz.
 *
 * Neden: KaTeX bir düzine yazı tipi ailesi getirir, sayfalar bunların birkaçını
 * kullanır. Hepsini ön-önbelleğe almak, tek sayfa açan birine ilk ziyarette
 * yüzlerce KiB boş indirme yaptırır. Aileleri elle listelemek de kırılgandır:
 * bir gün `\mathbb` yazılan sayfa çevrim dışıyken yedek yazı tipine düşer.
 *
 * Bu yüzden karar yayımlanan CSS'in kendisinden okunur (KaTeX'e özel bir ad yok):
 *  1. `@font-face` kuralları aile adını ve .woff2 dosyalarını verir.
 *  2. Aileyi uygulayan kuralların seçicileri, hangi sınıfların onu istediğini verir.
 *  3. Seçicideki sınıflardan biri çıktının hiçbir yerinde (HTML, JSON, betik)
 *     geçmiyorsa o kural hiçbir öğeyle eşleşemez.
 * Bir aileyi uygulayan kuralların hiçbiri eşleşemiyorsa dosyaları kullanılmıyordur.
 *
 * Kuşkuda aile "kullanılıyor" sayılır: sınıfsız seçici (`body`, `:root`),
 * `:not()` ya da kaçışlı sınıf adı içeren seçici, uygulayan kuralı bulunamayan
 * aile ve adı çıktıda doğrudan geçen aile (satır içi stil, Canvas yazısı)
 * ön-önbellekte kalır. Yanlış alarm birkaç KiB'tır; tersi çevrim dışı bozuk formüldür.
 *
 * Varsayım: sınıf adları çıktıda bütün olarak geçer. Matematik derleme anında
 * üretildiği için (docs/adr/0001-mimari.md) bu doğrudur.
 *
 * @param css Derlenmiş stil dosyalarının birleşik metni
 * @param documents Sınıf adı taşıyabilecek çıktılar (HTML, JSON, betik)
 * @returns Ön-önbellek dışında bırakılacak .woff2 dosya adları
 */
export function unusedFontFiles(css: string, documents: readonly string[]): string[] {
  // En içteki `başlık { bildirimler }` blokları: @media gibi sarmalayıcılar başlığa karışmaz.
  const rules = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g), ([, prelude = '', body = '']) => ({
    prelude: prelude.trim(),
    body,
  }));
  const isFontFace = (prelude: string) => prelude.endsWith('@font-face');

  const filesByFamily = new Map<string, string[]>();
  for (const { prelude, body } of rules) {
    if (!isFontFace(prelude)) continue;
    const family = /font-family:\s*["']?([^;"']+)/.exec(body)?.[1]?.trim();
    if (!family) continue;
    const files = Array.from(body.matchAll(/url\(\s*["']?([^"')]+\.woff2)/g), ([, url = '']) => path.posix.basename(url));
    filesByFamily.set(family, [...(filesByFamily.get(family) ?? []), ...files]);
  }

  const tokens = new Set(documents.flatMap((text) => text.match(/[\w-]+/g) ?? []));
  const canMatch = (selector: string) =>
    /\\|:not\(/.test(selector) ||
    Array.from(selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)).every(([, name = '']) => tokens.has(name));
  // Aile adı `font-family` değerinde tek başına, `font` kısaltmasında ise boyuttan sonra gelir.
  const applies = (body: string, family: string) =>
    body.split(/[:;,"']/).some((part) => part.trim() === family || part.endsWith(` ${family}`));

  const unused: string[] = [];
  for (const [family, files] of filesByFamily) {
    const applying = rules.filter(({ prelude, body }) => !isFontFace(prelude) && applies(body, family));
    const used =
      applying.length === 0 ||
      applying.some(({ prelude }) => prelude.split(',').some(canMatch)) ||
      documents.some((text) => text.includes(family));
    if (!used) unused.push(...files);
  }
  return unused;
}
