/**
 * Alt simge kaynakta LaTeX'teki gibi ayrı yazılır (`T_H`, `σ_akma`) ve her yüzeyde gerçek alt simge çıkar. Yazımı bilen tek
 * yer burasıdır: şablon (`SymbolText.astro`), adalar (`symbols.svelte.ts`), MDX gövdesi (`remark-subscripts.ts`), tuval
 * (`writeLabel`) ve SVG (`svgText`) hep `symbolParts`tan geçer.
 *
 * Yazım: tek başına duran rakam `₁` ile (`v₁`, `Fe₃C`); harfle birlikte olan alt çizgiyle (`r_b1`, `h_2s`); virgül, boşluk
 * ya da üssü taşıyan süslü parantezle (`p_{2,mutlak}`, `σ_{x′}`). Bitişik yazılan (`TH`) alt simge olmaz.
 *
 * Bu dosya başka hiçbir modülü içe aktarmaz: `astro.config.ts` onu (remark eklentisiyle) `@` takma adı henüz yokken yükler.
 */

/** Alt simge harften sonra başlar; kesme, üs, işleç ve boşluk onu bitirir: `T_H'yi`, `V_∞²`, `v_A′`. */
const SUBSCRIPT = /([\p{L}\p{M}′])(?:_(?:\{([^{}]+)\}|([∞⊥]|[\p{L}\d]+[₀-₉]*))|([₀-₉ₐ-ₜᵢ-ᵥ]+(?:[/,][₀-₉ₐ-ₜᵢ-ᵥ]+)*))/gu;

/** Metnin parçaları; tek sıradakiler alt simgedir: `F_c = 5` → `['F', 'c', ' = 5']`. Alt simgesiz metin tek parçadır. */
export const symbolParts = (text: string): string[] =>
  text
    .replace(SUBSCRIPT, (_, base: string, group?: string, word?: string, glyphs = '') => `${base}\0${group ?? (word ?? glyphs).normalize('NFKC')}\0`)
    .replace(/\0$/, '')
    .split('\0');

/**
 * Görünen yazının `textContent`i (`T_H` → `TH`): ekran okuyucuya verilen ya da ekrandaki yazıyla karşılaştırılan metin
 * (`aria-label`, duyuru, özet). Gözle okunan düz metin bunu değil `symbolPlain`i alır.
 */
export const symbolText = (text: string): string => symbolParts(text).join('');

/** Unicode'un alt simge karakterleri. */
const GLYPHS = '₀₁₂₃₄₅₆₇₈₉ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ';

/**
 * İşaretleme taşıyamayan ama gözle okunan metin (`<title>`, meta açıklaması, fare ipucu). Unicode alt simge olduğu gibi
 * kalır, alt çizgili olan ona çevrilir (`v_2` → `v₂`); bir karakterinin karşılığı yoksa bitişik yazılır (`T_L` → `TL`).
 *
 * Yalnızca derlemede çağrılır: tarayıcıya giden kod kullanırsa karakter listesi her sayfaya iner.
 */
export const symbolPlain = (text: string): string =>
  text.replace(SUBSCRIPT, (written: string, base: string, group?: string, word?: string) => {
    const sub = group ?? word?.normalize('NFKC');
    if (!sub) return written;
    const glyphs = [...sub].map((char) => [...GLYPHS].find((glyph) => glyph.normalize('NFKC') === char));
    return base + (glyphs.includes(undefined) ? sub : glyphs.join(''));
  });

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Görünen yazı, düz metinden güvenli HTML olarak: `T_H < 5` → `T<sub>H</sub> &lt; 5`. */
export const symbolHtml = (text: string): string =>
  symbolParts(escapeHtml(text))
    .map((part, i) => (i % 2 ? `<sub>${part}</sub>` : part))
    .join('');
