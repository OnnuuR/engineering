import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { AstroIntegration } from 'astro';
import { generateSW } from 'workbox-build';

/**
 * Derleme bittikten sonra `dist/` içeriğinden bir ön-önbellek (precache) listesi
 * çıkarıp `dist/sw.js` üretir.
 *
 * Neden eklenti değil de doğrudan workbox-build: bkz. docs/adr/0001-mimari.md.
 *
 * Strateji:
 * - Tüm statik çıktı (HTML dahil) ön-önbelleğe alınır; bir sürümün sayfaları ve
 *   betikleri birbiriyle tutarlı kalır, site çevrimdışı açılır.
 * - Güncelleme kullanıcı onaylıdır (skipWaiting: false). Yeni sürüm arka planda
 *   iner, sayfa "Yenile" düğmesi gösterir (src/scripts/register-sw.ts).
 * - Ön-önbellekte olmayan gezinmeler ağa gider; ağ yoksa /cevrimdisi/ sayfası döner.
 *   navigateFallback bilinçli olarak kapalı: çok sayfalı bir sitede yeni yayımlanan
 *   sayfaları eski servis çalışanının yutmasını engeller.
 *
 * Ölçek notu: ~300 sayfayı aşınca "hepsini ön-önbelleğe al" yerine kabuk +
 * ders bazlı "Çevrimdışı indir" modeline geçilir (docs/PLAN.md, Çevrimdışı).
 */
export default function serviceWorker(): AstroIntegration {
  return {
    name: 'atlas:service-worker',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const distDir = fileURLToPath(dir);
        const { count, size, warnings } = await generateSW({
          mode: 'production',
          globDirectory: distDir,
          swDest: path.join(distDir, 'sw.js'),
          globPatterns: ['**/*.{html,js,css,svg,png,woff2,webmanifest,json}'],
          globIgnores: ['sw.js', 'workbox-*.js'],
          // Astro'nun içerik-hash'li varlıkları zaten sürümlüdür; yeniden damgalanmaz.
          dontCacheBustURLsMatching: /^_astro\//,
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          directoryIndex: 'index.html',
          ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^gclid$/],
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
        for (const warning of warnings) logger.warn(warning);
        logger.info(`sw.js üretildi: ${count} dosya, ${(size / 1024).toFixed(0)} KiB ön-önbellek`);
      },
    },
  };
}
