import { moment, peak, pieces, shear, type Beam } from '@/lib/physics/beam';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin yerleşimi (saf). Üç bant aynı x ekseninde alt alta durur: yüklü kiriş, V diyagramı, M diyagramı. Ölçekler
 * yalnızca tuvalin boyundan gelir: 1 kN ile 1 kN·m aynı sayıda pikseldir, kuvvet oklarının hepsi tek ölçektedir.
 */
export type Point = readonly [x: number, y: number];

/** 19 yük durumunun en büyük değerleri: |V| [kN] ve M [kN·m]; bantların boyu bunlardır. */
const V_FULL = 16;
const M_FULL = 27;
/** Kuvvet oku: kN başına piksel (yükler, tepkiler ve kesimin yüzündeki V) */
export const ARROW = 2.5;
/** Kirişin üstü ve altı, mesnetlerin tabanı, V bandının üstü [px]; altta iki okuma satırı ve x ekseni kalır */
const BEAM_TOP = 50;
const BEAM_BOTTOM = 62;
const FOOT = 77;
const SHEAR_TOP = 120;
const MOMENT_ROW = 23;
const AXIS_ROW = 22;
/** Yayılı yükün oklarının boyu [px]: ölçekli değildir, her nokta aynı yükü taşır. */
export const COMB = 13;

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** A ve B mesnetlerinin x'i [px]; metre başına piksel */
  left: number;
  right: number;
  metre: number;
  beam: { top: number; bottom: number; axis: number; foot: number };
  /** kN ve kN·m başına piksel */
  unit: number;
  /** V = 0 ve M = 0 çizgilerinin y'si */
  shearAxis: number;
  momentAxis: number;
  /** Yazı satırlarının ortası */
  rows: { point: number; spread: number; reaction: number; shear: number; moment: number; ticks: number };
}

export function computeLayout(width: number, height: number, length = 6): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const left = compact ? 40 : 56;
  const right = width - (compact ? 22 : 40);
  const unit = (height - SHEAR_TOP - MOMENT_ROW - AXIS_ROW) / (2 * V_FULL + M_FULL);
  const shearBottom = SHEAR_TOP + 2 * V_FULL * unit;
  return {
    width,
    height,
    compact,
    font: width < 600 ? 12 : 13,
    left,
    right,
    metre: (right - left) / length,
    beam: { top: BEAM_TOP, bottom: BEAM_BOTTOM, axis: (BEAM_TOP + BEAM_BOTTOM) / 2, foot: FOOT },
    unit,
    shearAxis: SHEAR_TOP + V_FULL * unit,
    momentAxis: height - AXIS_ROW,
    rows: { point: 11, spread: BEAM_TOP - COMB - 9, reaction: FOOT + 11, shear: SHEAR_TOP - 12, moment: shearBottom + 10, ticks: height - 10 },
  };
}

export const atX = (l: Layout, x: number): number => l.left + x * l.metre;
export const atV = (l: Layout, v: number): number => l.shearAxis - v * l.unit;
/** Artı M yukarı çizilir: V, eğrinin eğimi olarak okunur. */
export const atM = (l: Layout, m: number): number => l.momentAxis - m * l.unit;

/** Boyanan parça: V'nin tek işaretli bir bölümü, altındaki alan ve M eğrisinin aynı bölümü */
interface Painted {
  sign: 'plus' | 'minus';
  /** V ile sıfır çizgisi arasında kalan dörtgen */
  area: Point[];
  /** Aynı aralıkta kalemin çizdiği eğri */
  curve: Point[];
}

const SAMPLE = 0.1;

export function paintedOf(l: Layout, beam: Beam, x: number): Painted[] {
  return pieces(beam, x).map(({ from, to, start, end }) => {
    const n = beam.spread > 0 ? Math.max(1, Math.ceil((to - from) / SAMPLE)) : 1;
    return {
      sign: start + end > 0 ? 'plus' : 'minus',
      area: [[atX(l, from), l.shearAxis], [atX(l, from), atV(l, start)], [atX(l, to), atV(l, end)], [atX(l, to), l.shearAxis]],
      curve: Array.from({ length: n + 1 }, (_, i): Point => {
        const at = from + ((to - from) * i) / n;
        return [atX(l, at), atM(l, moment(beam, at))];
      }),
    };
  });
}

/** V diyagramının bütün kiriş boyunca çizgisi, mesnetlerdeki ve tekil yükün altındaki sıçramalarla */
export function shearLine(l: Layout, beam: Beam): Point[] {
  const line = pieces(beam, beam.length).flatMap(({ from, to, start, end }): Point[] => [
    [atX(l, from), atV(l, start)],
    [atX(l, to), atV(l, end)],
  ]);
  return [[l.left, l.shearAxis], ...line, [l.right, l.shearAxis]];
}

/** Rulo: kesimde sıfır çizgisinden V'ye uzanan çubuk; tekil yükün altında V'nin iki değerini birden gösterir. */
export function rollerOf(l: Layout, beam: Beam, x: number): { x: number; plus: number; minus: number } {
  const { before, after } = shear(beam, x);
  return { x: atX(l, x), plus: Math.max(0, before, after) * l.unit, minus: Math.max(0, -before, -after) * l.unit };
}

/** Kalemin yönü: eğimi, kesimin hemen sağındaki V'dir. Bandın dışına taşacaksa kısalır; yer yoksa çizilmez. */
const HEADING = 26;
const HEADING_LEAST = 12;
export function headingOf(l: Layout, beam: Beam, x: number): [Point, Point] | null {
  if (x >= beam.length) return null;
  const slope = (shear(beam, x).after * l.unit) / l.metre;
  const along = 1 / Math.hypot(1, slope);
  const pen: Point = [atX(l, x), atM(l, moment(beam, x))];
  const room = slope > 0 ? pen[1] - atM(l, M_FULL) + 4 : l.momentAxis - pen[1];
  const length = Math.min(HEADING, (l.width - 4 - pen[0]) / along, slope === 0 ? Infinity : room / (along * Math.abs(slope)));
  if (length < HEADING_LEAST) return null;
  return [pen, [pen[0] + length * along, pen[1] - length * along * slope]];
}

/** V'nin sıfırdan geçtiği yer ve M'nin oradaki yüksekliği: kesim oraya varınca iki bandı birleştiren çizgi */
export function crossingOf(l: Layout, beam: Beam, x: number): { from: Point; to: Point } | null {
  const top = peak(beam);
  if (x < top.x) return null;
  return { from: [atX(l, top.x), l.shearAxis], to: [atX(l, top.x), atM(l, top.moment)] };
}

/** Kesimin sol yüzündeki V oku: artıysa aşağı. Boyu öbür kuvvetlerle aynı ölçektedir. */
const FACE = 5;
export function faceArrow(l: Layout, beam: Beam, x: number): { tail: Point; tip: Point } | null {
  const { before } = shear(beam, x);
  const half = (Math.abs(before) * ARROW) / 2;
  if (half < 1) return null;
  const [at, way] = [atX(l, x) + FACE, Math.sign(before)];
  return { tail: [at, l.beam.axis - way * half], tip: [at, l.beam.axis + way * half] };
}

/** Kesimin sol yüzündeki M yayı: alttan üste, saat yönünün tersine (artı M kirişin altını çeker). Boyu ölçekli değildir. */
const ARC = { offset: 5, radius: 14, half: (52 * Math.PI) / 180, steps: 12 } as const;
export function faceArc(l: Layout, x: number): Point[] {
  return Array.from({ length: ARC.steps + 1 }, (_, i): Point => {
    const angle = -ARC.half + (2 * ARC.half * i) / ARC.steps;
    return [atX(l, x) + ARC.offset + ARC.radius * Math.cos(angle), l.beam.axis - ARC.radius * Math.sin(angle)];
  });
}
