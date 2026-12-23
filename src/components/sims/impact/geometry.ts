import { bodiesOf, RANGES, STRIKE, type ImpactParams } from '@/lib/sim/impact.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: flaşlı fotoğraf, her flaşı kendi satırında. Aşağı doğru zaman ilerler; çarpma ortadaki
 * satırdadır ve değme noktası bütün satırlarda aynı düşey çizgidedir. İki ölçek de sabittir: yatay ölçek ızgaranın en
 * hızlı vurulanını, momentum ölçeği en ağır vuranı ve en büyük geri itişi sığdırır.
 */

/** Çarpmadan önceki ve sonraki flaş sayısı. Flaşlar 1 ms arayladır: 1 m/s, satır başına 1 mm kaymadır. */
export const FLASHES = 4;
/** En büyük sonraki hız [m/s]: en ağır vuran, en hafif vurulan, e = 1 */
const FASTEST = (2 * STRIKE * RANGES.mA.max) / (RANGES.mA.max + RANGES.mB.min);
/** En büyük momentum [kg·m/s] ve vuranın en büyük eksi momentumu (170 g'lık vuran, 400 g'lık vurulan, e = 1) */
const LARGEST = (RANGES.mA.max / 1000) * STRIKE;
const BACKWARD = 0.172 * LARGEST;

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Flaş saatlerinin sütunu [px]; sahne onun sağında başlar, `right`ta biter */
  axis: number;
  right: number;
  /** Değme noktası [px] ve yatay ölçek [px/mm] */
  contact: number;
  perMm: number;
  /** Çarpma satırı ve satır aralığı [px] */
  y0: number;
  pitch: number;
  /** 400 g'lık cismin yarıçapı [px] */
  radius: number;
  /** Çarpışmadan önceki ve sonraki okumaların satırları [px]: açıklık fotoğrafa bitişik, hızlar onun ötesinde */
  lines: { speedsBefore: number; approach: number; separation: number; speedsAfter: number };
  /** Momentum okları: sıfırın yeri, ölçek [px/(kg·m/s)], başlığın ve üç okun yüksekliği */
  momentum: { zero: number; perUnit: number; title: number; before: number; afterA: number; afterB: number };
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const [font, radius, pad, axis] = compact ? [12, width < 300 ? 10 : 12, 8, 28] : [13, 14, 14, 42];
  const right = width - pad;
  const lightest = 2 * radius * Math.cbrt(RANGES.mB.min / RANGES.mA.max);
  const perMm = (right - axis - 2 * radius - lightest) / (FLASHES * (STRIKE + FASTEST));
  const line = font + 5;
  const edge = radius + 5;
  // Üstte ve altta ikişer okuma satırı, en altta momentum; kalan yükseklik flaşlarındır.
  const strip = compact ? 60 : 66;
  const pitch = (height - 3 - 4 * line - 2 * edge - strip) / (2 * FLASHES);
  const first = 3 + 2 * line + edge;
  const last = first + 2 * FLASHES * pitch;
  const names = compact ? 46 : 54;
  const perUnit = (right - axis - names) / (LARGEST + BACKWARD);
  const base = height - strip;
  return {
    width, height, compact, font, axis, right, perMm, pitch, radius,
    contact: axis + 2 * radius + FLASHES * STRIKE * perMm,
    y0: first + FLASHES * pitch,
    lines: { speedsBefore: 3 + line / 2, approach: 3 + 1.5 * line, separation: last + edge + line / 2, speedsAfter: last + edge + 1.5 * line },
    momentum: { zero: axis + names + BACKWARD * perUnit, perUnit, title: base + 9, before: base + 26, afterA: base + 41, afterB: base + 50 },
  };
}

/** Yuvarın hacmi kütleyle orantılıdır; boyu fotoğrafın ölçeğinde değildir: `perMm` sahnenin genişliğini izler, yarıçap izlemez. */
export const radiusOf = (l: Layout, grams: number): number => l.radius * Math.cbrt(grams / RANGES.mA.max);

/** Bir flaşta iki cismin ve ortak kütle merkezinin yeri [px] */
interface Flash {
  /** Çarpmaya göre zaman [ms] */
  t: number;
  y: number;
  a: number;
  b: number;
  centre: number;
}

export interface Scene {
  flashes: Flash[];
  radii: { a: number; b: number };
}

export function sceneOf(l: Layout, params: ImpactParams): Scene {
  const { before, after } = bodiesOf(params);
  const radii = { a: radiusOf(l, params.mA), b: radiusOf(l, params.mB) };
  const flashes = Array.from({ length: 2 * FLASHES + 1 }, (_, i): Flash => {
    const t = i - FLASHES;
    const [first, second] = t < 0 ? before : after;
    const a = l.contact - radii.a + first.velocity * t * l.perMm;
    const b = l.contact + radii.b + second.velocity * t * l.perMm;
    return { t, y: l.y0 + t * l.pitch, a, b, centre: (first.mass * a + second.mass * b) / (first.mass + second.mass) };
  });
  return { flashes, radii };
}

/** İlk ya da son flaşta iki yüzeyin arası [px] */
export function gapOf({ flashes, radii }: Scene, end: 'first' | 'last'): { from: number; to: number; y: number } {
  const flash = flashes.at(end === 'first' ? 0 : -1)!;
  return { from: flash.a + radii.a, to: flash.b - radii.b, y: flash.y };
}

/** Uç uca momentum okları [px]: önce yalnızca vuranınki, sonra vuranınki ve onun ucundan başlayan vurulanınki. */
export function momentumArrows(l: Layout, params: ImpactParams): { before: readonly [number, number]; afterA: readonly [number, number]; afterB: readonly [number, number] } {
  const { before, after } = bodiesOf(params);
  const at = (value: number): number => l.momentum.zero + value * l.momentum.perUnit;
  const [start, joint] = [at(0), at(after[0].mass * after[0].velocity)];
  return {
    before: [start, at(before[0].mass * before[0].velocity)],
    afterA: [start, joint],
    afterB: [joint, joint + after[1].mass * after[1].velocity * l.momentum.perUnit],
  };
}
