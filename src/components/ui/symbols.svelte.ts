import { createRawSnippet } from 'svelte';
import { symbolHtml, symbolParts } from '@/lib/symbols';

/**
 * Alt simgeleriyle yazılan metin, adada ve görünümde: `{@render symbols(row.label)}`. Saran `<span>` esnek kutuda (`.tag`,
 * `.button`) yazıyı tek parça tutar; çıplak `F<sub>c</sub>` orada iki ayrı kutu olurdu. Şablondaki karşılığı `SymbolText.astro`.
 *
 * Aynı satırda ardından başka bir öğe geliyorsa aradaki boşluk metnin içine yazılır: `{@render symbols(`${row.label} `)}<span>…`.
 * Svelte `{@render}` ile `{#if}`in ardına bir yorum düğümü bırakır; Chromium, yorumun yanında tek başına duran boşluğu
 * erişilebilirlik ağacına almaz. Ekranda "Kütle m" yazan kaydırıcının adı "Kütlem" olurdu (bekçisi: tests/e2e/support/spaces.ts).
 * Alt simgeyle biten metnin sonundaki boşluk yine tek başına kalır; öyle bir metin kendi öğesine alınır, boşluk iki öğenin
 * arasında durur: `<span>{@render symbols(ad)}</span> <span>…`.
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
