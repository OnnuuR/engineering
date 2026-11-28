import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import svelte from '@astrojs/svelte';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import serviceWorker from './integrations/service-worker';
import { KATEX_OPTIONS } from './src/lib/math/katex-options';

// Alan adı belli olduğunda SITE_URL ortam değişkeniyle verilir (kanonik bağlantılar için).
const site = process.env.SITE_URL || undefined;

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
      remarkPlugins: [remarkMath],
      rehypePlugins: [[rehypeKatex, KATEX_OPTIONS]],
    }),
  },
  integrations: [svelte(), mdx(), serviceWorker()],
  vite: {
    resolve: {
      alias: { '@': new URL('./src', import.meta.url).pathname },
    },
  },
});
