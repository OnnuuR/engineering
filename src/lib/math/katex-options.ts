import type { KatexOptions } from 'katex';
// Göreli yol: bu dosyayı `astro.config.ts` de yükler ve orada `@` takma adı henüz yoktur.
import { TERM_MACROS } from '../sim/terms';

/**
 * Derleme anında KaTeX ayarları. Hem MDX gövdesi (rehype-katex) hem de
 * ön bilgideki formüller (`Formula.astro`) aynı ayarları kullanır.
 *
 * Terim makroları formülü çizimle eşler: `\st{p}` statik basınç terimini
 * `data-hl="static"` ile işaretler; stil dosyası onu mavi yazar, terime
 * dokununca simülasyonda aynı renkli öğe vurgulanır (src/scripts/concept-page.ts).
 * Makrolar terim sözlüğünden (src/lib/sim/terms.ts) türer.
 */
const term = (kind: string) => `\\htmlData{hl=${kind}}{#1}`;

export const KATEX_MACROS: Record<string, string> = Object.fromEntries(
  Object.entries(TERM_MACROS).map(([kind, macro]) => [macro, term(kind)]),
);

const HTML_COMMANDS = new Set(['\\htmlData']);

export const KATEX_OPTIONS: KatexOptions = {
  throwOnError: true,
  output: 'htmlAndMathml',
  macros: KATEX_MACROS,
  // Yalnızca makrolarımızın kullandığı tek HTML komutuna izin ver.
  trust: (context) => HTML_COMMANDS.has(context.command),
  // HTML uzantısı bilinçli kullanılıyor; diğer tüm katı mod ihlalleri derlemeyi durdurur.
  strict: (errorCode: string) => (errorCode === 'htmlExtension' ? 'ignore' : 'error'),
};
