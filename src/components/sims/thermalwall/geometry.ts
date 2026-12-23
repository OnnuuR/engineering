import { INSIDE, WALL_RANGES, thermalwallSim } from '@/lib/sim/thermalwall.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: üstte duvar kesiti (yatayda gerçek kalınlık, düşeyde sıcaklık), içinden geçen akı
 * oku, altta direnç zinciri (yatayda direnç). Ölçeklerin hepsi sabittir ve aralığın en büyük durumundan gelir.
 * Yüzey filmlerinin kesitteki genişliği şematiktir; zincirdeki uzunlukları gerçektir.
 */
export interface Layout {
  width: number;
  height: number;
  font: number;
  /** Kesitin solu (sıcaklık ekseni) ve sağı; duvarın iç yüzü; film genişliği; santimetre başına piksel */
  x0: number;
  x1: number;
  wall: number;
  film: number;
  perCm: number;
  /** Sıcaklık alanının üstü ve altı; derece başına piksel */
  top: number;
  bottom: number;
  perDegree: number;
  /** Akı okunun ekseni ve W/m² başına kalınlığı */
  arrowY: number;
  perFlux: number;
  /** Kesitin alt kenarı (ok dahil) */
  floor: number;
  chain: { x: number; y: number; h: number; perR: number };
}

/** Sıcaklık ekseninin uçları: en soğuk dış hava ile iç hava, altta ve üstte bir yazılık pay */
const T_TOP = 24;
const T_BOTTOM = -19;
export const T_TICKS = [20, 10, 0, -10] as const;
export const R_AXIS = 2.3;
export const R_TICKS = [0, 0.5, 1, 1.5, 2] as const;
/** En büyük akıda okun kalınlığı [px] */
const ARROW_MAX = 34;

const { brick, ins, tout, hout } = WALL_RANGES;
export const MAX_FLUX = thermalwallSim.solve({ brick: brick.min, ins: ins.min, tout: tout.min, hout: hout.max }).flux as number;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const x0 = compact ? 37 : 44;
  const x1 = width - 8;
  const air = compact ? 38 : 80;
  const film = compact ? 16 : 34;
  const wall = x0 + air + film;
  const chainH = compact ? 22 : 26;
  const chainY = height - 2 * font - 20 - chainH;
  const floor = chainY - font - 22;
  const arrowY = floor - ARROW_MAX / 2 - 8;
  const bottom = arrowY - ARROW_MAX / 2 - font - 14;
  const top = font + 12;
  return {
    width,
    height,
    font,
    x0,
    x1,
    wall,
    film,
    perCm: (x1 - wall - film - air) / (brick.max + ins.max),
    top,
    bottom,
    perDegree: (bottom - top) / (T_TOP - T_BOTTOM),
    arrowY,
    perFlux: ARROW_MAX / MAX_FLUX,
    floor,
    chain: { x: 12, y: chainY, h: chainH, perR: (width - 24) / R_AXIS },
  };
}

export const tempY = (l: Layout, t: number): number => l.top + (T_TOP - t) * l.perDegree;

export type Part = 'in' | 'brick' | 'ins' | 'out';
export interface Span {
  part: Part;
  x: number;
  w: number;
}
const PARTS = [
  ['in', 'rIn'],
  ['brick', 'rBrick'],
  ['ins', 'rIns'],
  ['out', 'rOut'],
] as const;

/** Uç uca dizilen parçalar; kalınlığı sıfır olan yalıtım listede yoktur. */
function joined(x: number, widths: Record<Part, number>): Span[] {
  const spans: Span[] = [];
  for (const [part] of PARTS) {
    if (widths[part] > 0) spans.push({ part, x, w: widths[part] });
    x += widths[part];
  }
  return spans;
}

/** Kesitteki katmanlar: tuğla ve yalıtım gerçek kalınlığıyla */
export const sectionSpans = (l: Layout, q: SimQuantities): Span[] =>
  joined(l.wall - l.film, { in: l.film, brick: (q.brick as number) * l.perCm, ins: (q.ins as number) * l.perCm, out: l.film });

/** Direnç zinciri: her parçanın uzunluğu direncidir */
export const chainSpans = (l: Layout, q: SimQuantities): Span[] =>
  joined(l.chain.x, {
    in: (q.rIn as number) * l.chain.perR,
    brick: (q.rBrick as number) * l.chain.perR,
    ins: (q.rIns as number) * l.chain.perR,
    out: (q.rOut as number) * l.chain.perR,
  });

/** Kırık sıcaklık çizgisi: iç hava, katman sınırları, dış hava */
export function profile(l: Layout, q: SimQuantities): Array<readonly [number, number]> {
  const drop: Record<Part, number> = { in: q.dIn as number, brick: q.dBrick as number, ins: q.dIns as number, out: q.dOut as number };
  let t = INSIDE;
  const points: Array<readonly [number, number]> = [[l.x0, tempY(l, t)]];
  const spans = sectionSpans(l, q);
  points.push([spans[0]!.x, tempY(l, t)]);
  for (const { part, x, w } of spans) {
    t -= drop[part];
    points.push([x + w, tempY(l, t)]);
  }
  points.push([l.x1, tempY(l, t)]);
  return points;
}
