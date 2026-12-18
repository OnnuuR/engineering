import { distFile, distPage } from './dist';
import { attr, textOf } from './html';

/**
 * Derlenmiş stil dosyalarının okunması. Derleyicinin küçülttüğü CSS'te yorum yoktur; kurallar
 * süslü parantezlerle iç içedir. Ayrıştırıcı yalnızca bunu izler: her bildirim bloğu, içinde
 * durduğu `@media` / `@container` koşullarıyla ve seçicisiyle döner.
 */
export interface CssRule {
  /** Dıştan içe, kuralı saran at-kuralların başlıkları (ör. `@media (prefers-reduced-motion:reduce)`). */
  context: string[];
  selector: string;
  /** Bildirimler, küçültülmüş hâliyle (`transition:none!important;…`). */
  body: string;
}

export function cssRules(css: string): CssRule[] {
  const rules: CssRule[] = [];
  const stack: string[] = [];
  let start = 0;
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index];
    if (char === '{') {
      stack.push(css.slice(start, index).trim());
      start = index + 1;
    } else if (char === '}') {
      const body = css.slice(start, index).trim();
      const selector = stack.pop() ?? '';
      // İç içe blok taşıyan at-kuralın kapanışı da buraya düşer; onun gövdesi boştur.
      if (!selector.startsWith('@') && body !== '') rules.push({ context: [...stack], selector, body });
      start = index + 1;
    }
  }
  return rules;
}

/** Sayfanın bütün stilleri: bağlı stil dosyaları ve satır içi `<style>` blokları, sayfadaki sırayla. */
export function pageCss(url: string): string {
  const html = distPage(url);
  return html
    .all('link[rel="stylesheet"], style')
    .map((node) => (node.tagName === 'style' ? textOf(node) : distFile(attr(node, 'href')!.replace(/^\//, ''))))
    .join('\n');
}
