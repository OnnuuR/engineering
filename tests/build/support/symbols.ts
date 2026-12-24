import { symbolParts } from '@/lib/symbols';
import { RAW_SUB, writtenSub } from '../../unit/support/label-runs';

/**
 * Alt simge yazımının yargısı. Öğrenci aynı büyüklüğü formülde `T_H`, metinde "TH" görmesin: sayfanın kendi LaTeX'i hangi
 * büyüklüklerin alt simgeli olduğunu söyler, metin onlara göre sınanır. Üç sorun aranır: ekrana ya da ekran okuyucuya
 * giden ham `_`, işaretlenmeden kalan `₁` ve bitişik yazım.
 *
 * Yargı saftır, metni toplamaz: kaynağı (`content.test.ts`), derlenmiş HTML'i (`dist.test.ts`) ve açık sayfayı
 * (`tests/e2e/a11y-axe.spec.ts`) okuyan testler aynı kuralı kullanır. Ne LaTeX'te ne de metnin başka bir yerinde alt simgeli
 * yazılmış büyüklüğün bitişik yazımını göremez.
 */

/**
 * Bir simgenin bitişik yazımıyla aynı yazılan Türkçe sözcükler, geçtikleri sayfanın adıyla (adresin son parçası): "en" ile
 * `e_n`, "ya" ile `y_a`. Kullanılmayan sözcük kalmaz (`dist.test.ts`).
 */
export const SAME_AS_WORD: Readonly<Record<string, readonly string[]>> = {
  dengeleme: ['mi'],
  'egrisel-hareket': ['an', 'en', 'et'],
  'geri-yaylanma': ['ya'],
};

/** Sayfada okunmayan yerler: betik, stil ve KaTeX'in kendi çizdiği formül. */
export const UNREAD = 'script, style, noscript, .katex';
/** Ekranda görünmeyen, ama ekran okuyucuya ya da sekmeye ulaşan metin. */
export const UNSEEN = 'title, [hidden], .sr-only';
/** Okunan öznitelikler. */
export const READ_ATTRIBUTES = ['aria-label', 'aria-description', 'aria-valuetext', 'aria-roledescription', 'title', 'alt', 'placeholder', 'data-load-failed'] as const;
/** Paylaşılan ve aranan metin. `og:locale` metin değil, dil kodudur (`tr_TR`). */
export const META = 'meta[content]:not([property="og:locale"])';
/** Sayfanın LaTeX kaynağı: KaTeX onu formülün yanında, ekrana çizilmeyen bir ek açıklamada taşır. */
export const LATEX = 'annotation[encoding="application/x-tex"]';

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
    .replace(/[{}\\]/g, '')
    .trim();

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

/** Taban ile alt simge; ikisinden biri simge değilse (`\sum_{n=1}`, "T_{en çok}") boş. */
function symbolOf(base: string, sub: string): LatexSymbol[] {
  if (!/^\p{L}+$/u.test(base) || !/^[\p{L}\p{Nd}′∞⊥/,]+$/u.test(sub)) return [];
  const loose = /\p{L}/u.test(sub) ? sub.replace(/\d/g, (digit) => `[${digit}${writtenSub(digit)}]`) : sub;
  return [{ joined: base + sub, written: base + writtenSub(sub), pattern: base + loose }];
}

/** Formüllerde alt simgeli yazılan büyüklükler, yinelenmeden. */
export function symbolsIn(latex: string): LatexSymbol[] {
  const found = Array.from(latex.matchAll(SUBSCRIBED), ([, taken = '', index = '']) => symbolOf(flat(taken), flat(index)));
  return [...new Map(found.flat().map((symbol) => [symbol.joined, symbol])).values()];
}

/** Metinde alt simgeyle yazılmış büyüklükler. Taban büyük harfli bir kısaltmaysa bütünü (`NPSH_a`), değilse son harfidir (`ρgh_L`). */
const writtenIn = (text: string): LatexSymbol[] => {
  const parts = symbolParts(text);
  return parts.flatMap((sub, i) => (i % 2 ? symbolOf(/(?<!\p{L})\p{Lu}{2,}$|\p{L}$/u.exec(parts[i - 1]!)?.[0] ?? '', sub) : []));
};

const excerpt = (text: string, at: number, length: number): string => {
  const from = Math.max(0, at - 24);
  return `${from > 0 ? '…' : ''}${text.slice(from, at + length + 24).replace(/\s+/g, ' ')}${at + length + 24 < text.length ? '…' : ''}`;
};

/**
 * Bitişik yazılmış büyüklükler, geçtikleri yerle. Hangi büyüklüğün alt simgeli olduğunu LaTeX'ten ve metinlerin kendisinden
 * bilir: bir yerde `W_net` yazan sayfada "Wnet" de sorundur. `words`: sayfada sözcük olarak da geçen yazımlar
 * (`SAME_AS_WORD`). Kesmeden sonra gelen harfler ektir ("S_yorulma'ya"), canlı değerin kimliği (`{{qL}}`) metin değildir.
 */
export function joinedSymbols(texts: readonly string[], latex: string, words: readonly string[] = []): string[] {
  const symbols = [...symbolsIn(latex), ...texts.flatMap(writtenIn)]
    .filter(({ joined }) => !words.includes(joined))
    .sort((a, b) => b.joined.length - a.joined.length);
  if (symbols.length === 0) return [];
  // Simgeler harf, rakam, `′∞⊥/,` taşır: düzenli ifadede kaçış isteyen karakter yoktur.
  const patterns = [...new Set(symbols.map((symbol) => symbol.pattern))].join('|');
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}_′'])[Δ½j]?(${patterns})(?![\\p{L}\\p{M}\\p{Nd}_])`, 'gu');
  return texts.flatMap((raw) => {
    const text = raw.replace(/\{\{[^{}]*\}\}/g, '#');
    return [...text.matchAll(pattern)].map((match) => {
      const { written } = symbols.find((symbol) => symbol.joined === match[1]!.normalize('NFKC'))!;
      return `${match[1]} → ${written}: ${excerpt(text, match.index, match[0].length)}`;
    });
  });
}

/** Sayfada yazan metinler. */
export interface PageTexts {
  /** Görünen metin düğümleri. İşaretli alt simge onları böler: `T<sub>H</sub>` "T" ile "H"dir. */
  seen: readonly string[];
  /** Öznitelikler, meta alanları, gizli metin */
  unseen?: readonly string[];
  /** Alt simgesi gerçekten çizilmiş yazılar, kaynak yazımıyla: `<sub>` taşıyan büyüklükler (`T_{H}`), tuvalin yazıları */
  drawn?: readonly string[];
}

interface Allowed {
  /** Bir simgenin bitişik yazımıyla aynı yazılan sözcükler (`SAME_AS_WORD`) */
  words?: readonly string[];
  /** Kavram adları. Kırıntı, listeler ve sayfa bağları onları düz metin basar: alt simge orada Unicode ile durur ("Rulman Ömrü: L₁₀"). */
  titles?: readonly string[];
}

/**
 * Sayfanın yazım sorunları; boş dizi temizdir. Ham `_` her yerde sorundur: ekran okuyucu "alt çizgi" der. İşaretlenmemiş `₁`
 * ile bitişik yazım yalnızca görünen metinde sorundur; işaretleme taşıyamayan yerde doğru yazım onlardır (`<title>`,
 * `aria-label`).
 */
export function symbolProblems({ seen, unseen = [], drawn = [] }: PageTexts, latex: string, { words = [], titles = [] }: Allowed = {}): string[] {
  const find = (kind: string, mark: RegExp, text: string): string[] => {
    const found = mark.exec(text);
    return found ? [`${kind}: ${excerpt(text, found.index, found[0].length)}`] : [];
  };
  const lower = (text: string) => text.toLocaleLowerCase('tr');
  const plain = titles.filter((title) => RAW_SUB.test(title)).map(lower);
  const untitled = (text: string): string =>
    plain.reduce((rest, title) => {
      const at = lower(rest).indexOf(title);
      return at < 0 ? rest : rest.slice(0, at) + rest.slice(at + title.length);
    }, text);
  return [
    ...[...seen, ...unseen].flatMap((text) => find('ham alt çizgi', /_/, text)),
    ...seen.flatMap((text) => find('işaretlenmemiş alt simge', /[₀-₉ₐ-ₜᵢ-ᵥ]/u, untitled(text))),
    ...joinedSymbols([...seen, ...drawn], latex, words),
  ];
}
