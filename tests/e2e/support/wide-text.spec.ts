import { expect, test } from '@playwright/test';
import { applyWideText, enlargeText } from './wide-text';

/**
 * Yerleşim testlerinin dayandığı iki yardımcının kendi güvencesi: döndüklerinde stil
 * sayfanın tamamına uygulanmış olmalıdır. Uygulanmamışsa onları kullanan her test
 * eski yerleşimi ölçer ve neyi kaçırdığını göstermeden geçer.
 */
const CONCEPT = '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/';

test.describe('hareket azaltılmışken', () => {
  test.beforeEach(async ({ page }) => {
    // Yarışın koşulu: site bu ayarda her stil değişikliğini bir karelik geçişe çevirir.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(CONCEPT);
    // Kare başına yoklayan bekleme, stilin eklendiği anı kare sınırına hizalar: stili
    // `addStyleTag` ile ekleyip hemen ölçen bir test bu sırada çoğu kez eski yerleşimi görür.
    await page.waitForFunction(() => document.querySelector('.lab canvas') !== null);
  });

  test('applyWideText dönünce bütün öğelerin metin aralığı genişlemiştir', async ({ page }) => {
    await applyWideText(page);
    const unchanged = await page.evaluate(
      () =>
        Array.from(document.body.querySelectorAll('*')).filter(
          (element) => getComputedStyle(element).letterSpacing === 'normal',
        ).length,
    );
    expect(unchanged).toBe(0);
  });

  test('applyWideText ek stili de aynı adımda uygular', async ({ page }) => {
    // Gövde yazısı kök boyutun katıdır (rem); başlıklar görünüm genişliğine de bağlı olduğundan ölçülmez.
    const bodySize = () => page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
    const before = await bodySize();
    await applyWideText(page, 'html { font-size: 200% !important; }');
    expect(await bodySize()).toBeCloseTo(before * 2, 1);
  });

  test('enlargeText dönünce kökten kalıtan yazı boyutları da büyümüştür', async ({ page }) => {
    const sizes = () =>
      page.evaluate(() =>
        ['html', 'body', '.toc a', '.quiz'].map((selector) =>
          parseFloat(getComputedStyle(document.querySelector(selector) as Element).fontSize),
        ),
      );
    const before = await sizes();
    await enlargeText(page, 150);
    const after = await sizes();
    expect(after.map((size) => Math.round(size * 100))).toEqual(before.map((size) => Math.round(size * 150)));
  });
});
