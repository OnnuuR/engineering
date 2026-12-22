import { INITIAL_BOW, growthFactor, halfWave, modeShape, type EndsId } from '@/lib/physics/buckling';
import { GROWTH_SHOWN } from '@/lib/sim/buckling.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin yerleşimi (saf): solda etkin boyun ölçü çizgisi ve kolon, sağda yük göstergesi, sol üst köşede
 * kesit. Metre ölçeği ve göstergenin ölçeği tuvalin boyundan gelir, duruma bağlı değildir.
 */
/** Izgaradaki en uzun kolon [m] ve göstergenin üst ucu [kN] */
const LENGTH_FULL = 2;
export const GAUGE_FULL = 80;
/** Yana sapma bu kadar kat büyütülerek çizilir (lejantta yazar). */
export const EXAGGERATION = 10;
/** Burkulmuş kolonun simgesel yayı, boya oranla: hesaplanmış bir sapma değildir. */
export const BUCKLED_BOW = 0.22;

const TOP = 50;
const BOTTOM = 34;
/** Göstergenin genişliği, sağındaki yazı sütunu ve altta duruma ayrılan satır [px] */
const BAR = 12;
const GAUGE_TEXT = 79;
/** Yük okunun boyu [px] */
export const ARROW = 28;

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** Kolonun ekseni ve mesnet düzeyi [px]; metre başına piksel */
  axis: number;
  base: number;
  s: number;
  /** Ölçü çizgisinin x'i */
  dim: number;
  bar: { left: number; right: number; top: number; bottom: number };
  /** Kesitin merkezi ve milimetre başına piksel */
  section: { x: number; y: number; s: number };
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const axis = compact ? 88 + Math.max(0, width - 262) * 0.18 : width * 0.36;
  const left = compact ? width - GAUGE_TEXT - BAR : width * 0.64;
  return {
    width,
    height,
    compact,
    axis,
    base: height - BOTTOM,
    s: (height - TOP - BOTTOM) / LENGTH_FULL,
    dim: axis - 25,
    bar: { left, right: left + BAR, top: 34, bottom: height - BOTTOM },
    section: { x: compact ? 26 : 48, y: compact ? 26 : 44, s: compact ? 1 : 1.6 },
  };
}

export type Point = readonly [x: number, y: number];

export interface ColumnState {
  length: number;
  ends: EndsId;
  /** P/P_kr; bodur kolonda `NaN` */
  ratio: number;
  buckled: boolean;
}

/** En büyük yana sapma [px]: L/500 × büyüme × abartma; büyüme yazılan sınırda durur. Bodur kolon düz çizilir. */
export function bowOf(l: Layout, c: ColumnState): number {
  if (c.buckled) return BUCKLED_BOW * c.length * l.s;
  if (Number.isNaN(c.ratio)) return 0;
  return INITIAL_BOW * Math.min(GROWTH_SHOWN, growthFactor(c.ratio)) * EXAGGERATION * c.length * l.s;
}

/** Kolonun alttan `t` oranındaki noktası */
export const onColumn = (l: Layout, c: ColumnState, t: number): Point => [
  l.axis + bowOf(l, c) * modeShape(c.ends, t),
  l.base - t * c.length * l.s,
];

const STEPS = 48;
export const columnLine = (l: Layout, c: ColumnState): Point[] =>
  Array.from({ length: STEPS + 1 }, (_, i) => onColumn(l, c, i / STEPS));

export interface EffectiveSpan {
  top: number;
  bottom: number;
  /** Yarım dalganın alt yarısı kolonun altında kalır (konsol): çizgi açık uçludur. */
  open: boolean;
  /** Kolondaki büküm noktaları: etkin boyun kolonun üstüne düşen uçları */
  marks: Point[];
}

export function effectiveSpan(l: Layout, c: ColumnState): EffectiveSpan {
  const [from, to] = halfWave(c.ends);
  const y = (t: number) => l.base - Math.max(0, t) * c.length * l.s;
  return { top: y(to), bottom: y(from), open: from < 0, marks: [from, to].filter((t) => t >= 0).map((t) => onColumn(l, c, t)) };
}

/** Yükün göstergedeki y'si; ölçeğin üstündeki değer üst uçta durur. */
export const gaugeY = (l: Layout, load: number): number =>
  l.bar.bottom - (Math.min(load, GAUGE_FULL) / GAUGE_FULL) * (l.bar.bottom - l.bar.top);
