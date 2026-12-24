import { subSize, type Measure } from '@/components/sims/shared/canvas';
import { symbolParts } from '@/lib/symbols';

/**
 * Tuval yazısının genişliği, uçtan uca koşunun yazı tipinde (DejaVu Sans; bkz. `DEJAVU_ADVANCE`)
 * ölçülmüş karakter genişliklerinden [em, yukarı yuvarlanmış]: `system-ui` yığını o yazı tipine
 * çözülürken her karakterin 100 px'teki `measureText` genişliği, düz ve kalın. Tabloda olmayan
 * karakter 1 em sayılır (geniş tarafta kalır).
 */
const REGULAR: ReadonlyArray<readonly [string, number]> = [
  ['\u202f', 0.2],
  ['ıijl', 0.28],
  ['IİJ', 0.3],
  [' ,.', 0.32],
  [':/', 0.34],
  ['f', 0.36],
  ['t()', 0.4],
  ['r', 0.42],
  ['sşz', 0.53],
  ['cç', 0.55],
  ['L', 0.56],
  ['kF', 0.58],
  ['vy', 0.6],
  ['P', 0.61],
  ['aeoöTY', 0.62],
  ['0123456789bdgğhnpuüESŞ', 0.64],
  ['K', 0.66],
  ['ABVZ', 0.69],
  ['CÇR', 0.7],
  ['UÜ', 0.74],
  ['N', 0.75],
  ['H', 0.76],
  ['DGĞ', 0.78],
  ['OÖ', 0.79],
  ['=−+', 0.84],
  ['M', 0.87],
  ['%', 0.96],
  ['m', 0.98],
  ['—', 1],
];
const BOLD: ReadonlyArray<readonly [string, number]> = [
  ['\u202f', 0.2],
  ['ıijl ', 0.35],
  ['/', 0.37],
  ['IİJ,.', 0.38],
  [':', 0.4],
  ['f', 0.44],
  ['()', 0.46],
  ['t', 0.48],
  ['r', 0.5],
  ['z', 0.59],
  ['cçsş', 0.6],
  ['L', 0.64],
  ['vy', 0.66],
  ['k', 0.67],
  ['ae', 0.68],
  ['oöEFT', 0.69],
  ['0123456789', 0.7],
  ['bdgğhnpuü', 0.72],
  ['SŞYZ', 0.73],
  ['CÇP', 0.74],
  ['B', 0.77],
  ['AKRV', 0.78],
  ['UÜ', 0.82],
  ['GĞ', 0.83],
  ['DHN=−+', 0.84],
  ['OÖ', 0.86],
  ['M—', 1],
  ['%', 1.01],
  ['m', 1.05],
];

const table = (rows: ReadonlyArray<readonly [string, number]>) =>
  new Map(rows.flatMap(([chars, em]) => [...chars].map((ch) => [ch, em] as const)));
const WIDTHS = { regular: table(REGULAR), bold: table(BOLD) };

/** Alt simge kendi boyuyla sayılır (`T_H`: tam boy `T`, küçük `H`); tarayıcıdaki ölçü de öyledir (`measureIn`). */
const byRuns =
  (measure: Measure): Measure =>
  (text, size, weight) =>
    symbolParts(text).reduce((sum, part, i) => sum + measure(part, i % 2 ? subSize(size) : size, weight), 0);

const dejavu: Measure = (text, size, weight) => {
  const widths = weight >= 600 ? WIDTHS.bold : WIDTHS.regular;
  return [...text].reduce((sum, ch) => sum + (widths.get(ch) ?? 1), 0) * size;
};
export const dejavuMeasure: Measure = byRuns(dejavu);

/** Dar bir yazı tipinin karşılığı (ortalama 0,5 em): yerleşim yazı daraldığında da çakışmasız kalmalı. */
export const narrowMeasure: Measure = byRuns((text, size) => text.length * size * 0.5);

/**
 * WCAG 1.4.12 metin aralığı (harf arası 0,12 em, sözcük arası 0,16 em) uygulanmış DejaVu: kullanıcı
 * aralığı açtığında da yazılar sahnede çakışmasız kalmalı (uçtan uca testin geniş aralık durumu).
 * Tuval aralığı tuval öğesinin hesaplanmış stilinden alır; em orada öğenin yazı boyutudur (sitenin
 * gövde yazısı, 17 px), tuvale yazılan yazınınki değil.
 */
const CANVAS_EM = 17;
export const wideSpacingMeasure: Measure = byRuns(
  (text, size, weight) =>
    dejavu(text, size, weight) +
    [...text].length * 0.12 * CANVAS_EM +
    [...text].filter((ch) => ch === ' ' || ch === '\u202f').length * 0.16 * CANVAS_EM,
);
