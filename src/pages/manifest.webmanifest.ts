import type { APIRoute } from 'astro';
import { SITE } from '@/config/site';

/**
 * Web uygulama manifesti. PWA kurulumu ve Android paketi (Trusted Web Activity)
 * bu dosyayı okur; site kimliği `src/config/site.ts` içinde tek yerde durur.
 */
export const GET: APIRoute = () => {
  const manifest = {
    id: '/',
    name: SITE.name,
    short_name: SITE.shortName,
    description: SITE.description,
    lang: SITE.locale,
    dir: 'ltr',
    start_url: '/?kaynak=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: SITE.backgroundColor,
    theme_color: SITE.themeColor,
    categories: ['education'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      {
        name: 'Tekrar',
        url: '/tekrar/',
        description: 'Bugünkü tekrar kartları',
        // Simgesiz kısayolu Bubblewrap atlar; Android paketinde uzun basma kısayolu çıkmaz.
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
  });
};
