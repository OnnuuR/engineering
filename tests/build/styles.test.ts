import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cssRules, pageCss, type CssRule } from './support/css';
import { DIST, distFile, distUrls, ROOT } from './support/dist';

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

describe('simülasyon görünümlerinin stili', () => {
  const SIMS = path.join(ROOT, 'src/components/sims');
  /** Stil etiketi taşıyan bileşenler, klasöre göreli yoluyla (`carnot/CarnotView.svelte`). */
  const styled = readdirSync(SIMS, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.svelte') && /^<style/m.test(readFileSync(path.join(SIMS, file), 'utf8')))
    .map((file) => file.split(path.sep).join('/'));
  /** JavaScript parçasının kendi taşıdığı stillerin kapsam sınıfları. */
  const injected = (source: string): string[] => [...source.matchAll(/hash:[`'"](svelte-[a-z0-9]+)[`'"],code:/g)].map((match) => match[1]!);
  const chunks = readdirSync(path.join(DIST, '_astro')).filter((file) => file.endsWith('.js'));

  it('görünümün kendi parçasındadır; hiçbir sayfa, kullandığı görünümünkini bile, taşımaz', () => {
    // Ayrı CSS olarak çıkan görünüm stili bütün kavram sayfalarına yazılır (astro.config.ts, `simStyles`):
    // her yeni görünüm öbür sayfaların HTML'ini büyütür ve değiştirir.
    const views = styled.filter((file) => file.endsWith('View.svelte'));
    expect(views.length).toBeGreaterThan(0);
    for (const file of views) {
      const name = path.posix.basename(file, '.svelte');
      const own = chunks.filter((chunk) => chunk.startsWith(`${name}.`));
      expect(own, file).toHaveLength(1);
      expect(injected(distFile(`_astro/${own[0]}`)), `${file}: stil parçada değil`).not.toEqual([]);
    }

    const scopes = new Set(chunks.flatMap((chunk) => injected(distFile(`_astro/${chunk}`))));
    const classes = new Set(
      styled.flatMap((file) => [...readFileSync(path.join(SIMS, file), 'utf8').matchAll(/^\s*\.(swatch--[\w-]+)/gm)].map((match) => match[1]!)),
    );
    expect(classes.size).toBeGreaterThan(0);
    for (const url of distUrls()) {
      const css = pageCss(url);
      expect([...new Set(css.match(/svelte-[a-z0-9]+/g))].filter((scope) => scopes.has(scope)), url).toEqual([]);
      expect([...new Set(css.match(/swatch--[\w-]+/g))].filter((name) => classes.has(name)), url).toEqual([]);
    }
  });

  it('görünümler ortak stil dosyasından başka CSS dosyası içe aktarmaz', () => {
    // İçe aktarılan `.css` dosyası bileşenin stili gibi parçaya konmaz, yine her kavram sayfasına yazılır.
    const imported = readdirSync(SIMS, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(?:svelte|ts)$/.test(file))
      .flatMap((file) => [...readFileSync(path.join(SIMS, file), 'utf8').matchAll(/import\s+(?:[^'";]*from\s+)?['"]([^'"]+\.css[^'"]*)['"]/g)].map((match) => `${file}: ${match[1]}`))
      .filter((entry) => !entry.endsWith(': ../shared/sim-view.css'));
    expect(imported).toEqual([]);
  });
});
