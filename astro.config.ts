import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import svelte from '@astrojs/svelte';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import serviceWorker from './integrations/service-worker';
import { remarkSubscripts } from './src/lib/content/remark-subscripts';
import { remarkTieUnits } from './src/lib/content/remark-tie-units';
import { KATEX_OPTIONS } from './src/lib/math/katex-options';

// Alan adı belli olduğunda SITE_URL ortam değişkeniyle verilir (kanonik bağlantılar için).
const site = process.env.SITE_URL || undefined;

/**
 * Görünümlerin ve ortak parçalarının (`src/components/sims/`) kapsamlı stili kendi JavaScript parçasında gelir;
 * bileşen kurulurken, ilk boyamadan önce eklenir. Ayrı CSS olarak çıksaydı Astro onu her kavram sayfasına
 * yazardı: istemci adasının stillerini dinamik içe aktarmaların ardından da toplar, bütün görünümler de
 * laboratuvarın (`ConceptLab`) dinamik içe aktarmasıdır. Sınayan: tests/build/styles.test.ts.
 */
const simStyles = ({ filename }: { filename: string }) =>
  filename.includes('/src/components/sims/') ? { css: 'injected' as const } : undefined;

export default defineConfig({
  site,
  output: 'static',
  trailingSlash: 'always',
  i18n: {
    // Türkçe kökte yayımlanır; İngilizce eklendiğinde '/en/' önekiyle gelir.
    defaultLocale: 'tr',
    locales: ['tr'],
    routing: { prefixDefaultLocale: false },
  },
  markdown: {
    // Astro 7'nin varsayılan işleyicisi Sätteri'dir; remark/rehype eklentileri
    // (derleme anında KaTeX) için unified işleyicisi açıkça seçilir. MDX bunu devralır.
    processor: unified({
      // YAML ve şablon metinleri düz tırnak kullanır; MDX gövdesi de aynı kalsın diye kapalı.
      smartypants: false,
      remarkPlugins: [remarkMath, remarkTieUnits, remarkSubscripts],
      rehypePlugins: [[rehypeKatex, KATEX_OPTIONS]],
    }),
  },
  integrations: [svelte({ dynamicCompileOptions: simStyles }), mdx(), serviceWorker()],
  vite: {
    resolve: {
      // `URL.pathname` yüzde kodludur: yolunda boşluk ya da Türkçe harf olan bir
      // klasörde ("Masaüstü") var olmayan bir dizini gösterir ve derleme kırılır.
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
  },
});
