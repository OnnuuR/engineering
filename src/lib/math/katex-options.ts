import type { KatexOptions } from 'katex';

/**
 * Derleme anında KaTeX ayarları. Hem MDX gövdesi (rehype-katex) hem de
 * ön bilgideki formüller (`Formula.astro`) aynı ayarları kullanır.
 *
 * Enerji terimi makroları formülü çizimle eşler: `\st{p}` statik basınç terimini
 * `data-hl="static"` ile işaretler; stil dosyası onu mavi yazar, terime
 * dokununca simülasyonda aynı renkli öğe vurgulanır (src/scripts/concept-page.ts).
 */
const term = (name: string) => `\\htmlData{hl=${name}}{#1}`;

export const KATEX_MACROS: Record<string, string> = {
  '\\st': term('static'),
  '\\dy': term('dynamic'),
  '\\el': term('elevation'),
};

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
