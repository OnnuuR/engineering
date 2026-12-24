import { expect, test, type Page } from './support/test';
import { answerQuizWrongOf, finishCases, PAGES, predictOn, TEMPLATE_FIXTURE } from './support/concepts';
import { openDoors } from './support/doors';
import { wrongSymbols } from './support/symbols';
import { applyWideText } from './support/wide-text';

/**
 * Yazı tipinden bağımsız yerleşim: metin genişleyince (geniş bir sistem yazı tipi
 * ya da kullanıcının metin aralığı ayarı) hiçbir sayfa yana kaymaz.
 */
/**
 * Kabuk sayfaları, sayfa türü başına bir: ana sayfa, katalog, ders, konu (TEMPLATE_FIXTURE'ınki),
 * tekrar, çevrim dışı, 404. Kavram sayfaları aşağıdaki "laboratuvar açıkken" testinde ve
 * layout-robustness'in %200 yazı testinde sınanır.
 */
const SHELL_PAGES = [
  '/',
  '/makine/',
  '/makine/akiskanlar-mekanigi/',
  TEMPLATE_FIXTURE.topicUrl,
  '/tekrar/',
  '/cevrimdisi/',
  '/boyle-bir-sayfa-yok/',
];

/** Görünüm alanının sağına taşan ilk metin parçaları; boş dizi taşma olmadığını gösterir. */
async function overflowingText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !node.textContent?.trim()) continue;
      // Kendi kutusunda yana kayan alanlar (içindekiler şeridi, tablo) sayfayı taşırmaz.
      // Formülün ekran okuyucu kopyası (`.katex-mathml`) da `.sr-only` gibi 1 px'e kırpılıdır:
      // satır sonuna düşen bir formülde ölçüsü görünüm alanını aşar ama ne çizilir ne sayfayı taşırır.
      if (parent.closest('.sr-only, [hidden], .toc, .readout, .katex-display, .katex-mathml')) continue;
      range.selectNodeContents(node);
      const right = Math.max(0, ...Array.from(range.getClientRects(), (rect) => rect.right));
      if (right > width + 0.5) found.push(`${node.textContent.trim().slice(0, 40)} (${Math.round(right)} px)`);
    }
    return found.slice(0, 5);
  });
}

// En dar telefon genişliğinde, yazı iki katına büyük (sistem yazı ölçeğinin kaba karşılığı) ve
// metin aralığı genişken: ikisi birlikte 360 px'teki tek başına hâllerinden daha zorlayıcıdır
// (tek kırılma noktası 48rem, ikisi de onun altındadır).
// Ders ve konu sayfaları kavram listesini taşır: satırdaki numara, başlık ve etiketler dar kalınca alt alta dizilir.
// Tek bir uzun sözcük ("boyutlandırılması") kart kutusundan genişleşir; sözcük içinden bölünmezse sayfa yana kayar.
test.describe('kabuk sayfası: 320 px, yazı %200, metin aralığı geniş', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  for (const path of SHELL_PAGES) {
    test(`${path} yana taşmaz; gezinme bağlantıları ekranın içindedir`, async ({ page }) => {
      await page.goto(path);
      await applyWideText(page, 'html { font-size: 200% !important; }');
      expect(await overflowingText(page)).toEqual([]);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
          message: `${path}: sayfa yana taşıyor (px)`,
        })
        .toBe(0);
      const { scrollWidth, clientWidth, navRight } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        navRight: Math.max(
          ...Array.from(document.querySelectorAll('.site-header nav a')).map((link) => link.getBoundingClientRect().right),
        ),
      }));
      expect(scrollWidth).toBe(clientWidth);
      expect(navRight).toBeLessThanOrEqual(clientWidth);
    });
  }
});

test.describe('telefon genişliğinde metin aralığı genişletilince', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const concept of PAGES) {
    test(`${concept.key}: kavram sayfası, laboratuvar açıkken de yana taşmaz`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(concept.url);
      await predictOn(page, concept);
      // Bitmiş alıştırma: en uzun sonuç metni ve örnek listesi de ölçülür. Bir örnekte önce yanlış, sonra doğru seçeneğe
      // tıklanır: telefonda sonuç dört seçeneğin altında, ekranın dışında belirir ve kendiliğinden görünür alana gelir.
      if ('classify' in concept) {
        // Saç kurutmanın sonucu en uzunudur: düğmesiyle birlikte ekrana sığmaz, klavyenin kaydırması onu bütün göstermez.
        const clicked = concept.classify.findIndex((example) => example.id === 'kurutma');
        await finishCases(page, concept, [0], [clicked], [clicked]);
      }
      await openDoors(page);
      await applyWideText(page);
      expect(await overflowingText(page)).toEqual([]);
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBe(clientWidth);

      // "Yaygın yanılgı: …" etiketi serbest uzunlukta bir başlık taşır; tek satıra zorlanırsa soru
      // kartını, onunla birlikte bütün sayfayı yana taşırır. Quiz yanlış cevaplanınca da sığar.
      await answerQuizWrongOf(page, concept);
      // Etiketlerin hepsi yalnızca burada görünür: erişilebilirlik yürüyüşü her maddenin ilk seçeneğini işaretler.
      expect(await wrongSymbols(page)).toEqual([]);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
          message: 'quiz yanlış cevaplandı, genişletilmiş metin: sayfa yana taşıyor (px)',
        })
        .toBe(0);
    });
  }
});
