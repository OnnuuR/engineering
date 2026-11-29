import { expect, test, type Page } from '@playwright/test';
import { WIDE_TEXT } from './support/wide-text';

/**
 * Yazı tipinden bağımsız yerleşim: metin genişleyince (geniş bir sistem yazı tipi
 * ya da kullanıcının metin aralığı ayarı) hiçbir sayfa yana kaymaz.
 */
const CONCEPT = '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/';
const PAGES = ['/', '/makine/', '/makine/akiskanlar-mekanigi/', '/makine/akiskanlar-mekanigi/bernoulli/', CONCEPT, '/tekrar/', '/cevrimdisi/', '/boyle-bir-sayfa-yok/'];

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
      await page.addStyleTag({ content: WIDE_TEXT });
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
      await page.addStyleTag({ content: `${WIDE_TEXT} html { font-size: 200% !important; }` });
      expect(await overflowingText(page)).toEqual([]);
    });
  }

  test('kavram sayfası, simülasyon açıkken de yana taşmaz', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(CONCEPT);
    await page.getByRole('button', { name: 'Azalır', exact: true }).click();
    await expect(page.getByRole('slider', { name: /Boğaz kesit alanı/ })).toBeEnabled();
    await page.addStyleTag({ content: WIDE_TEXT });
    expect(await overflowingText(page)).toEqual([]);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBe(clientWidth);
  });
});
