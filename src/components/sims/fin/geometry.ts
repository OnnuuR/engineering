import { excessShare } from '@/lib/physics/fin';
import { AIR, FIN_RANGES, ROOT, finOf, finSim, type FinParams } from '@/lib/sim/fin.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: solda sıcak duvar, ondan sağa uzanan kanatçıklar, altta sönme boyunun cetveli ve atılan ısının
 * çubuğu. Bütün ölçekler sabittir ve sıfırları fizikseldir: boy 20 cm'yi, okun boyu 60 °C'lik farkı, okun kalınlığı
 * h = 100'ü, çubuk ızgaranın en büyük ısısını (240 W) sığdırır. Şeridin kalınlığı (1 mm) ölçekli değildir.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Q yazısının boyu [px] */
  bigFont: number;
  /** Duvarın sağ yüzü, yani köklerin yeri [px] ve boyun ölçeği [px/cm] */
  root: number;
  perCm: number;
  /** Kanatçıkların alanı [px] */
  top: number;
  bottom: number;
  /** Şeridin çizilen kalınlığı ve yüzey ile okun arası [px] */
  strip: number;
  gap: number;
  /** 60 °C'lik farkta okun boyu [px]; h başına kalınlığı; başının boyu ve gövdenin iki yanına taşan payı */
  arrow: number;
  perH: number;
  head: { length: number; spread: number };
  ruler: { y: number; height: number };
  bar: { x: number; y: number; height: number; perWatt: number };
}

const { pieces: PIECES, length: LENGTH, h: H } = FIN_RANGES;
const MAX_HEAT = finSim.solve({ length: LENGTH.max, h: H.max }).ideal as number;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const [font, bigFont, strip, gap] = compact ? [12, 17, 12, 2] : [13, 21, 14, 3];
  const root = compact ? 26 : 48;
  const pad = compact ? 8 : 12;
  const perCm = (width - root - pad) / LENGTH.max;
  const barHeight = compact ? 20 : 24;
  const barY = height - font - 12 - barHeight;
  const ruler = { y: barY - bigFont - font - 26, height: 6 };
  const top = font + 14;
  const bottom = ruler.y - 6;
  return {
    width,
    height,
    compact,
    font,
    bigFont,
    root,
    perCm,
    top,
    bottom,
    strip,
    gap,
    // Dört sıra varken komşu kanatçıkların okları arasında 6 px kalır.
    arrow: ((bottom - top) / PIECES.max - strip - 2 * gap - 6) / 2,
    // Bir santimetrede bir ok: başlar h = 100 iken de komşusuna değmez.
    perH: Math.min(compact ? 5 : 7, 0.3 * perCm) / H.max,
    head: { length: compact ? 6 : 8, spread: Math.min(compact ? 2 : 3.5, 0.13 * perCm) },
    ruler,
    bar: { x: pad, y: barY, height: barHeight, perWatt: (width - 2 * pad) / MAX_HEAT },
  };
}

/** `row`uncu kanatçığın ekseni; sıralar alana eşit aralıkla dağılır. */
const rowY = (l: Layout, pieces: number, row: number): number => l.top + ((row + 0.5) * (l.bottom - l.top)) / pieces;
export const alongX = (l: Layout, cm: number): number => l.root + cm * l.perCm;

/**
 * Çizilen bir şerit. Malzemenin adresi, şerit tek parçayken kökten uzaklığıdır [cm]: kesilen parça duvara taşınınca
 * adresi değişmez, yalnızca yeri ve sıcaklığı değişir.
 */
export interface Strip {
  /** Sol ucu ve ekseni [px] */
  x: number;
  y: number;
  from: number;
  to: number;
  /** Adresteki noktanın havayla farkı, köktekine oranla: kökte 1, havada 0 */
  share: (address: number) => number;
  /** Okların adresleri [cm] */
  arrows: readonly number[];
}

/** Duvara takılı n eşit kanatçık; yaklaşık her santimetrede bir ok */
export function restStrips(l: Layout, params: FinParams): Strip[] {
  const piece = params.length / params.pieces;
  const fin = finOf(params);
  const count = Math.max(1, Math.round(piece));
  return Array.from({ length: params.pieces }, (_, row) => {
    const from = row * piece;
    return {
      x: l.root,
      y: rowY(l, params.pieces, row),
      from,
      to: from + piece,
      share: (address) => excessShare(fin, Math.min(fin.length, Math.max(0, (address - from) / 100))),
      arrows: Array.from({ length: count }, (_, i) => from + ((i + 0.5) * piece) / count),
    };
  });
}

/** Bir oktaki uzunluklar [px]: yüzeyden çıkar, boyu oradaki sıcaklık farkıyla orantılıdır. */
export interface HeatArrow {
  x: number;
  /** Yüzeydeki ucu ve havadaki sivri ucu */
  tail: number;
  tip: number;
}

/** Şeridin iki yüzünden çıkan oklar: önce üstteki, sonra alttaki */
export const arrowsOf = (l: Layout, strip: Strip): HeatArrow[] =>
  strip.arrows.flatMap((address) => {
    const x = strip.x + (address - strip.from) * l.perCm;
    const length = strip.share(address) * l.arrow;
    return [-1, 1].map((side): HeatArrow => {
      const tail = strip.y + side * (l.strip / 2 + l.gap);
      return { x, tail, tip: tail + side * length };
    });
  });

/** Cetvelin çentikleri [px]: ℓ ve 2ℓ; 20 cm'yi aşan çizilmez. */
export const rulerMarks = (l: Layout, q: SimQuantities): number[] =>
  [1, 2].map((times) => times * (q.decay as number)).filter((cm) => cm <= LENGTH.max + 1e-6).map((cm) => alongX(l, cm));

/** Uçtaki sıcaklık farkının köktekine oranı; metinler ve yerleşim aynı sayıya bakar. */
export const tipShare = (q: SimQuantities): number => ((q.tip as number) - AIR) / (ROOT - AIR);
