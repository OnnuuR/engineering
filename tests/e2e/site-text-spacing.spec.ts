import { expect, test, type Page } from './support/test';
import { answerQuizWrongOf, CONCEPTS, predictOn } from './support/concepts';
import { openDoors } from './support/doors';
import { applyWideText } from './support/wide-text';

/**
 * Yazı tipinden bağımsız yerleşim: metin genişleyince (geniş bir sistem yazı tipi
 * ya da kullanıcının metin aralığı ayarı) hiçbir sayfa yana kaymaz.
 */
// Aynı konudaki iki kavram aynı konu sayfasını verir; adlar tekrarlanırsa Playwright dosyayı listelemez.
const PAGES = [
  ...new Set([
    '/',
    '/makine/',
    '/makine/akiskanlar-mekanigi/',
    // Kavram sayfaları aşağıdaki "simülasyon açıkken" testinde ve %200 yazı testinde sınanır.
    ...CONCEPTS.map((concept) => concept.topicUrl),
    '/tekrar/',
    '/cevrimdisi/',
    '/boyle-bir-sayfa-yok/',
  ]),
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

test.describe('telefon genişliğinde metin aralığı genişletilince', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const path of PAGES) {
    test(`${path} yana taşmaz`, async ({ page }) => {
      await page.goto(path);
      await applyWideText(page);
      expect(await overflowingText(page)).toEqual([]);
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBe(clientWidth);
    });
  }

  // Yazı iki katına büyüyünce tek bir uzun sözcük ("boyutlandırılması") kart kutusundan genişleşir;
  // sözcük içinden bölünmezse sayfa yana kayar. Liste sayfaları en uzun sözcükleri taşır.
  for (const path of ['/', '/makine/', '/makine/akiskanlar-mekanigi/']) {
    test(`${path} yazı iki katına büyütülünce de yana taşmaz`, async ({ page }) => {
      await page.goto(path);
      await applyWideText(page, 'html { font-size: 200% !important; }');
      expect(await overflowingText(page)).toEqual([]);
    });
  }

  for (const concept of CONCEPTS) {
    test(`${concept.key}: kavram sayfası, simülasyon açıkken de yana taşmaz`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(concept.url);
      await predictOn(page, concept);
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
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
          message: 'quiz yanlış cevaplandı, genişletilmiş metin: sayfa yana taşıyor (px)',
        })
        .toBe(0);
    });
  }
});
