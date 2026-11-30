/**
 * Site genelinde formül ↔ çizim vurgusu yapılabilen terim türleri ve formüldeki makroları.
 * Sözlük site genelindedir: aynı terim her sayfada aynı renktedir (renkler `global.css` içinde).
 * Simülasyona özgü olan, çiziminin bu türlerden hangilerini gösterebildiği ve o sayfada ne
 * dediğidir (`SimDefinition.highlights`).
 *
 * Bu dosya başka hiçbir modülü içe aktarmaz: KaTeX ayarları (`katex-options.ts`) onu
 * `astro.config.ts` yüklenirken, `@` takma adı henüz yokken okur.
 */
export const TERM_MACROS = {
  static: '\\st',
  dynamic: '\\dy',
  elevation: '\\el',
} as const;

export type TermKind = keyof typeof TERM_MACROS;

const TERM_KINDS = Object.keys(TERM_MACROS) as TermKind[];

export function isTermKind(value: unknown): value is TermKind {
  return typeof value === 'string' && Object.hasOwn(TERM_MACROS, value);
}

/**
 * Makronun bütün bir komut olarak geçtiği yerler: ardından harf gelmez (`\dy`, `\dying`in başı
 * sayılmaz). Kaynaktaki ters bölü regex'te kaçışlanır.
 */
const commandPattern = (macro: string): RegExp => new RegExp(`${macro.replaceAll('\\', '\\\\')}(?![a-zA-Z])`);

/**
 * LaTeX kaynağında kullanılan terim türleri, yinelenmeden. KaTeX makronun bağımsız değişkenini
 * süslü parantezsiz de alır (`\dy v`, `\dy\rho`): bu biçimler de sayılır ki renkli bir terim
 * vurgu düğmesiz kalmasın; yazılmalarını ise `unbracedTermsIn` yasaklatır.
 */
export function termKindsIn(latex: string): TermKind[] {
  return TERM_KINDS.filter((kind) => commandPattern(TERM_MACROS[kind]).test(latex));
}

/** Bağımsız değişkeni `{…}` içinde olmayan makrolar (`\dy v`, `\dy {v}`); terim yalnızca `\dy{v}` biçiminde yazılır. */
export function unbracedTermsIn(latex: string): TermKind[] {
  return TERM_KINDS.filter((kind) => new RegExp(`${commandPattern(TERM_MACROS[kind]).source}(?!\\{)`).test(latex));
}

/** Bir simülasyonun çiziminde öne çıkarabildiği terim ve o sayfadaki adı. */
export interface SimHighlight {
  kind: TermKind;
  /** Vurgu düğmelerinde ve çizimin yanındaki "Vurgu: …" düğmesinde görünen ad */
  label: string;
}
