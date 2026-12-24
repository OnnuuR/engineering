import { createRawSnippet } from 'svelte';
import { symbolHtml, symbolParts } from '@/lib/symbols';

/**
 * Alt simgeleriyle yazılan metin, adada ve görünümde: `{@render symbols(row.label)}`. Saran `<span>` esnek kutuda (`.tag`,
 * `.button`) yazıyı tek parça tutar; çıplak `F<sub>c</sub>` orada iki ayrı kutu olurdu. Şablondaki karşılığı `SymbolText.astro`.
 */
export const symbols = createRawSnippet((text: () => string) => ({
  // Tarayıcıda içini `setup` doldurur; HTML yazan ve kaçışlayan kod sayfaya inmez.
  render: () => `<span>${import.meta.env.SSR ? symbolHtml(text()) : ''}</span>`,
  setup(node) {
    // Okuma satırları her karede yeniden kurulur; değişmeyen metin DOM'a yeniden yazılmaz.
    const shown = $derived(text());
    // `$effect` değil: o, bileşen kurulurken açık olan bir `{#if}` kalkınca yaşamayı sürdürür ve konsola uyarı yazardı.
    $effect.pre(() => {
      node.replaceChildren(
        ...symbolParts(shown).map((part, i) => (i % 2 ? Object.assign(document.createElement('sub'), { textContent: part }) : part)),
      );
    });
  },
}));
