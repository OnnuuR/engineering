import { describe, expect, it } from 'vitest';
import { cssRules, pageCss, type CssRule } from './support/css';
import { distUrls } from './support/dist';

/**
 * Yenilemede kaymayan sayfanın stile bağlı iki koşulu (docs/adr/0005-genis-ekran-duzeni.md). İkisi de
 * tarayıcıda ancak yükteki makinede ya da hiç görünmeyen bozulmalardır; uçtan uca testler onları
 * her koşuda yakalayamaz, burada her sayfanın derlenmiş stillerinde denetlenir.
 */

const inMedia = (rule: CssRule, condition: RegExp): boolean => rule.context.some((at) => condition.test(at.replace(/\s+/g, '')));
const REDUCED = /^@media\(prefers-reduced-motion:reduce\)$/;
const NO_PREFERENCE = /^@media\(prefers-reduced-motion:no-preference\)$/;

describe('yenilemede kaymayan sayfanın stilleri', () => {
  it('hareket azaltılınca geçişler kapalıdır, kısaltılmış değildir', () => {
    // Kısa ama açık bir geçiş (`transition-duration: 0.01ms`, özellik varsayılanı `all`) yüklemede stili
    // sonradan değişen her öğede, yerleşimi belirleyen özelliklerde de, ilk kare çizilene dek eski değeri
    // tutuyordu: yükteki makinede yenilenen sayfada okunan satır 20 ile 170 px kayıyordu.
    for (const url of distUrls()) {
      const reduced = cssRules(pageCss(url)).filter((rule) => inMedia(rule, REDUCED));
      const universal = reduced.filter((rule) => rule.selector.split(',').includes('*'));
      expect(universal.map((rule) => rule.body).join(';'), url).toMatch(/(?:^|;)transition:none!important(?:;|$)/);
      for (const rule of reduced) {
        expect(rule.body, `${url}: ${rule.selector}`).not.toMatch(/transition-duration:(?!0s?(?:!|;|$))/);
      }
    }
  });

  it('yumuşak kaydırma yalnızca sayfa yüklendikten sonra ve hareket azaltılmamışsa geçerlidir', () => {
    // Yükleme sırasında da geçerli olsaydı tarayıcı yenilemede eski konuma atlamaz, sayfanın başından
    // oraya kayardı (`data-loaded`: src/scripts/page-loaded.ts, yüklemeden bir kare sonra).
    for (const url of distUrls()) {
      const smooth = cssRules(pageCss(url)).filter((rule) => /(?:^|;)scroll-behavior:smooth/.test(rule.body));
      expect(smooth.length, url).toBeGreaterThan(0);
      for (const rule of smooth) {
        const where = `${url}: ${[...rule.context, rule.selector].join(' ')}`;
        expect(inMedia(rule, NO_PREFERENCE), where).toBe(true);
        for (const selector of rule.selector.split(',')) expect(selector, where).toContain('[data-loaded]');
      }
    }
  });
});
