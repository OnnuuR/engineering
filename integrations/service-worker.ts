import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { AstroIntegration } from 'astro';
import { generateSW } from 'workbox-build';
import { unusedFontFiles } from './font-usage';

/**
 * `dist/` içeriğinden bir ön-önbellek (precache) listesi çıkarıp `dist/sw.js` üretir.
 *
 * Neden eklenti değil de doğrudan workbox-build: bkz. docs/adr/0001-mimari.md.
 *
 * Strateji:
 * - Tüm statik çıktı (HTML dahil) ön-önbelleğe alınır; bir sürümün sayfaları ve
 *   betikleri birbiriyle tutarlı kalır, site çevrim dışı açılır. Dışarıda kalanlar:
 *   hiçbir sayfanın kullanmadığı yazı tipleri (bkz. font-usage.ts) ve yalnızca
 *   sunucunun döndürdüğü 404 sayfası.
 * - Güncelleme kullanıcı onaylıdır (skipWaiting: false). Yeni sürüm arka planda
 *   iner, sayfa "Yenile" düğmesi gösterir (src/scripts/register-sw.ts).
 * - Ön-önbellekte olmayan gezinmeler ağa gider; ağ yoksa /cevrimdisi/ sayfası döner.
 *   navigateFallback bilinçli olarak kapalı: çok sayfalı bir sitede yeni yayımlanan
 *   sayfaları eski servis çalışanının yutmasını engeller.
 *
 * Ölçek notu: ~300 sayfayı aşınca "hepsini ön-önbelleğe al" yerine kabuk +
 * ders bazlı "Çevrim dışı indir" modeline geçilir (docs/PLAN.md, "Çevrim dışı" başlığı).
 *
 * Denetim notu: workbox-build 7.4.1'in glob ve minimatch bağımlılıkları için açık
 * iki uyarı (GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249) bilinçli olarak kabul edildi
 * (package.json, pnpm.auditConfig). İkisi de yalnızca burada, derleme anında ve
 * bu dosyadaki desenlerle çalışır; tarayıcıya gitmez. Düzeltme glob'un üç ana
 * sürüm ötesinde; workbox-build bağımlılığını yükseltince kabul listesi silinir.
 */
export async function generateServiceWorker(distDir: string): Promise<{ count: number; size: number }> {
  const files = await readdir(distDir, { recursive: true });
  const read = (extension: RegExp) =>
    Promise.all(files.filter((file) => extension.test(file)).map((file) => readFile(path.join(distDir, file), 'utf8')));
  const [stylesheets, documents] = await Promise.all([read(/\.css$/), read(/\.(html|json|js)$/)]);
  const unusedFonts = unusedFontFiles(stylesheets.join('\n'), documents);

  const { count, size, warnings } = await generateSW({
    mode: 'production',
    globDirectory: distDir,
    swDest: path.join(distDir, 'sw.js'),
    globPatterns: ['**/*.{html,js,css,svg,png,webp,woff2,webmanifest,json}'],
    globIgnores: ['sw.js', 'workbox-*.js', '404.html', ...unusedFonts.map((file) => `**/${file}`)],
    // Astro'nun içerik-hash'li varlıkları zaten sürümlüdür; yeniden damgalanmaz.
    dontCacheBustURLsMatching: /^_astro\//,
    maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
    directoryIndex: 'index.html',
    // Hiçbir sayfa sorgu dizgisine göre değişmez. Manifestteki açılış adresi
    // ('/?kaynak=pwa') dahil her sorgulu adres ön-önbellekteki sayfayla eşleşmeli;
    // yoksa kurulu uygulama çevrim dışı açılışta "Çevrim dışısın" sayfasına düşer.
    ignoreURLParametersMatching: [/.*/],
    cleanupOutdatedCaches: true,
    clientsClaim: true,
    skipWaiting: false,
    navigateFallback: null,
    sourcemap: false,
    runtimeCaching: [
      {
        urlPattern: ({ request }) => request.mode === 'navigate',
        handler: 'NetworkOnly',
        options: {
          precacheFallback: { fallbackURL: '/cevrimdisi/index.html' },
        },
      },
    ],
  });
  // Uyarı derlemeyi durdurur: sınırı aşan dosya sessizce ön-önbellek dışında
  // kalırsa onu isteyen sayfa çevrim dışıyken bozulur ve bunu kimse fark etmez.
  if (warnings.length > 0) throw new Error(`Servis çalışanı üretilemedi:\n${warnings.join('\n')}`);
  return { count, size };
}

/** Derleme bittikten sonra servis çalışanını üretir. */
export default function serviceWorker(): AstroIntegration {
  return {
    name: 'atlas:service-worker',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const { count, size } = await generateServiceWorker(fileURLToPath(dir));
        logger.info(`sw.js üretildi: ${count} dosya, ${(size / 1024).toFixed(0)} KiB ön-önbellek`);
      },
    },
  };
}
