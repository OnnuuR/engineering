import { writtenSub } from '../../unit/support/label-runs';

/**
 * Alt simge yazımının yargısı. Öğrenci aynı büyüklüğü formülde `T_H`, metinde "TH" görmesin: sayfanın kendi LaTeX'i hangi
 * büyüklüklerin alt simgeli olduğunu söyler, metin onlara göre sınanır. İki sorun aranır: ekrana ya da ekran okuyucuya
 * giden ham `_` ve bitişik yazım.
 *
 * Yargı saftır, metni toplamaz: kaynağı, derlenmiş HTML'i ve açık sayfayı okuyan testler aynı kuralı kullanır. Formülde
 * karşılığı olmayan büyüklüğün bitişik yazımını (yalnız metinde geçen "Tç") göremez.
 */
const GREEK: Readonly<Record<string, string>> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν',
  xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Phi: 'Φ',
  Sigma: 'Σ', Omega: 'Ω', infty: '∞', perp: '⊥',
};
/** İçindekini olduğu gibi bırakan komutlar: yazı tipi, üst işaret ve terim renkleri (`src/lib/sim/terms.ts`). */
const WRAPPERS = new Set(['text', 'mathrm', 'mathbf', 'mathit', 'vec', 'dot', 'ddot', 'bar', 'hat', 'st', 'dy', 'el']);

const flat = (latex: string): string =>
  latex
    .replace(/\\([A-Za-z]+)/g, (_, name: string) => (WRAPPERS.has(name) ? '' : (GREEK[name] ?? name)))
    .replaceAll("'", '′')
    .replace(/[{}\\]/g, '');

/** `T_H`, `\dot{Q}_L`, `\mathrm{NPSH}_a`, `r^2_{b1}`: taban, araya giren üs ya da üssü, alt simge (tüketilmez: içindeki de okunur). */
const SUBSCRIBED =
  /(\\[A-Za-z]+\s*\{[^{}]*\}|\\[A-Za-z]+|[A-Za-z])(?:'|\^(?:\{[^{}]*\}|.))*_(?=(\{(?:[^{}]|\{[^{}]*\})*\}|\\[A-Za-z]+\s*(?:\{[^{}]*\})?|.))/g;

export interface LatexSymbol {
  /** Bitişik yazımı: `TH`, `NPSHa` */
  joined: string;
  /** Kaynaktaki yazımı: `T_H`, `NPSH_a` */
  written: string;
  /** Bitişik yazımın kalıbı; alt simgede harfle birlikte duran rakam `₁` diye de yazılmış olabilir (`r_b1` yerine "rb₁") */
  pattern: string;
}

/** Formüllerde alt simgeli yazılan büyüklükler, yinelenmeden. */
export function symbolsIn(latex: string): LatexSymbol[] {
  const symbols = new Map<string, LatexSymbol>();
  for (const [, taken = '', index = ''] of latex.matchAll(SUBSCRIBED)) {
    const [base, sub] = [flat(taken), flat(index)];
    if (!/^\p{L}+$/u.test(base) || !/^[\p{L}\p{Nd}′∞⊥/,]+$/u.test(sub)) continue;
    const loose = /\p{L}/u.test(sub) ? sub.replace(/\d/g, (digit) => `[${digit}${writtenSub(digit)}]`) : sub;
    symbols.set(base + sub, { joined: base + sub, written: base + writtenSub(sub), pattern: base + loose });
  }
  return [...symbols.values()];
}

const excerpt = (text: string, at: number, length: number): string => {
  const from = Math.max(0, at - 24);
  return `${from > 0 ? '…' : ''}${text.slice(from, at + length + 24).replace(/\s+/g, ' ')}${at + length + 24 < text.length ? '…' : ''}`;
};

/**
 * Bitişik yazılmış büyüklükler, geçtikleri yerle. `words`: sayfada sözcük olarak da geçen yazımlar ("an" ile `a_n`, "ya" ile
 * `y_a`). Kesmeden sonra gelen harfler ektir ("S_yorulma'ya"), canlı değerin kimliği (`{{qL}}`) metin değildir.
 */
export function joinedSymbols(texts: readonly string[], latex: string, words: readonly string[] = []): string[] {
  const symbols = symbolsIn(latex)
    .filter(({ joined }) => !words.includes(joined))
    .sort((a, b) => b.joined.length - a.joined.length);
  if (symbols.length === 0) return [];
  // Simgeler harf, rakam, `′∞⊥/,` taşır: düzenli ifadede kaçış isteyen karakter yoktur.
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}_′'])[Δ½j]?(${symbols.map((symbol) => symbol.pattern).join('|')})(?![\\p{L}\\p{M}\\p{Nd}_])`, 'gu');
  return texts.flatMap((raw) => {
    const text = raw.replace(/\{\{[^{}]*\}\}/g, '#');
    return [...text.matchAll(pattern)].map((match) => {
      const { written } = symbols.find((symbol) => symbol.joined === match[1]!.normalize('NFKC'))!;
      return `${match[1]} → ${written}: ${excerpt(text, match.index, match[0].length)}`;
    });
  });
}

/** Sayfada yazan metinler. `seen`: görünen metin düğümleri. `unseen`: öznitelikler, meta alanları, gizli metin. */
export interface PageTexts {
  seen: readonly string[];
  unseen?: readonly string[];
}

/**
 * Sayfanın yazım sorunları; boş dizi temizdir. Ham `_` her yerde sorundur: ekran okuyucu "alt çizgi" der. Bitişik yazım
 * yalnızca görünen metinde sorundur; işaretleme taşıyamayan yerde doğru yazım odur (`aria-label`, `<title>`).
 */
export function symbolProblems({ seen, unseen = [] }: PageTexts, latex: string, words: readonly string[] = []): string[] {
  const raw = [...seen, ...unseen].flatMap((text) => (text.includes('_') ? [`ham alt çizgi: ${excerpt(text, text.indexOf('_'), 1)}`] : []));
  return [...raw, ...joinedSymbols(seen, latex, words)];
}
