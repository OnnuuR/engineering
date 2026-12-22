import { mohrCircle, rotateStress, type PlaneStress } from '@/lib/physics/mohr';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin yerleşimi (saf): eleman ve daire. Telefonda eleman üstte, değerleri sağında, daire altta; geniş
 * tuvalde eleman solda, değerleri altında, daire sağda. İki ölçek de tuvalin boyundan gelir ve gerilmeye
 * bağlı değildir: ok boyu, noktanın yeri ve yarıçap gerilmeyle orantılıdır.
 */
/** Izgaradaki en büyük |σ| = 150 MPa ve en büyük R = √(100² + 50²) ≈ 111,8 MPa: ölçekler bunlara göre. */
const SIGMA_FULL = 150;
const RADIUS_FULL = 112;

/** Elemanın tasarım birimleri: kare yarı kenarı, okun yüzden payı, MPa başına ok boyu, x′ adının yeri, dış yarıçap */
const HALF = 24;
const GAP = 9;
const PER_MPA = 0.36;
const AXIS_NAME = 95;
const REACH = 103;
/** Kayma okunun yüze uzaklığı */
const SHEAR_GAP = 5;

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** Elemanın merkezi ve tasarım biriminin piksel karşılığı */
  ex: number;
  ey: number;
  k: number;
  /** Değer yazılarının yeri: telefonda sol üst köşe, geniş tuvalde ilk satırın ortası */
  textX: number;
  textY: number;
  /** Daire bölmesi: sol ve sağ kenar, σ = 0'ın x'i, σ ekseninin y'si, MPa başına piksel, alt sınır */
  left: number;
  right: number;
  ox: number;
  oy: number;
  s: number;
  top: number;
  bottom: number;
}

/** Daire bölmesinin yan payı ve alt/üst payı (nokta adı, ölçek sayıları) [px] */
const SIDE = 30;
const VERTICAL = 40;
export const ROW = 18;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  if (compact) {
    const upper = height * 0.44;
    const k = Math.min((width - 100) / (2 * REACH), upper / (2 * REACH));
    const s = Math.min((width - 2 * SIDE) / (2 * SIGMA_FULL), ((height - upper) / 2 - VERTICAL) / RADIUS_FULL);
    // Eleman ile değer sütunu birlikte ortalanır.
    const spare = Math.max(0, width - 2 * REACH * k - 100);
    const ex = REACH * k + spare / 2;
    return {
      width, height, compact, ex, ey: upper / 2, k,
      textX: ex + REACH * k + 8, textY: upper / 2 - 40,
      left: 0, right: width, ox: width / 2, oy: (upper + height) / 2 - 4, s, top: upper, bottom: height,
    };
  }
  const split = width * 0.42;
  const rows = 3 * ROW + 12;
  const k = Math.min(split / (2 * REACH), (height - rows - 8) / (2 * REACH));
  const block = 2 * REACH * k + rows;
  const top = (height - block) / 2;
  const s = Math.min((width - split - 2 * SIDE) / (2 * SIGMA_FULL), (height / 2 - VERTICAL) / RADIUS_FULL);
  return {
    width, height, compact, ex: split / 2, ey: top + REACH * k, k,
    textX: split / 2, textY: top + 2 * REACH * k + ROW / 2 + 4,
    left: split, right: width, ox: (split + width) / 2, oy: height / 2 - 4, s, top: 0, bottom: height,
  };
}

export type Point = readonly [x: number, y: number];
export interface Arrow {
  kind: 'normal' | 'shear';
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Elemanın eksen takımındaki (x′, y′) tasarım birimi noktanın pikseli; açı saat yönünün tersine artı. */
export function onElement(l: Layout, theta: number, u: number, v: number): Point {
  const a = (theta * Math.PI) / 180;
  return [l.ex + l.k * (u * Math.cos(a) - v * Math.sin(a)), l.ey - l.k * (u * Math.sin(a) + v * Math.cos(a))];
}

export const square = (l: Layout, theta: number): Point[] =>
  ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([u, v]) => onElement(l, theta, u * HALF, v * HALF));

/** x′ adının yeri (en uzun okun ötesi) */
export const axisNameAt = (l: Layout, theta: number): Point => onElement(l, theta, AXIS_NAME, 0);
/** x′ ekseninin çizgisi: merkezden adın önüne */
export const axisLine = (l: Layout, theta: number): [Point, Point] => [onElement(l, theta, 0, 0), onElement(l, theta, AXIS_NAME - 9, 0)];

/** Dört yüzün normal ve kayma okları. Çekme yüzden dışarı, basma yüze doğru; kayma yüz boyunca. */
export function elementArrows(l: Layout, stress: PlaneStress, theta: number): Arrow[] {
  const { sigmaN, sigmaT, tau } = rotateStress(stress, theta);
  const arrows: Arrow[] = [];
  const push = (kind: Arrow['kind'], from: Point, to: Point) =>
    arrows.push({ kind, x0: from[0], y0: from[1], x1: to[0], y1: to[1] });
  // Yüzün yerel takımı: n dış normal, t onun saat yönünün tersine 90° dönmüşü.
  const faces = [
    { n: [1, 0], sigma: sigmaN, shear: tau },
    { n: [0, 1], sigma: sigmaT, shear: -tau },
    { n: [-1, 0], sigma: sigmaN, shear: tau },
    { n: [0, -1], sigma: sigmaT, shear: -tau },
  ] as const;
  for (const { n, sigma, shear } of faces) {
    const t = [-n[1], n[0]] as const;
    const at = (out: number, along: number) => onElement(l, theta, n[0] * out + t[0] * along, n[1] * out + t[1] * along);
    const size = Math.abs(sigma) * PER_MPA;
    if (size > 0.5) {
      const near = at(HALF + GAP, 0);
      const far = at(HALF + GAP + size, 0);
      if (sigma > 0) push('normal', near, far);
      else push('normal', far, near);
    }
    const half = (shear * PER_MPA) / 2;
    if (Math.abs(half) > 0.25) push('shear', at(HALF + SHEAR_GAP, -half), at(HALF + SHEAR_GAP, half));
  }
  return arrows;
}

/** Gerilme çiftinin dairedeki pikseli: τ ekseninin artı ucu aşağıdadır. */
export const onCircle = (l: Layout, sigma: number, tau: number): Point => [l.ox + sigma * l.s, l.oy + tau * l.s];

export interface CircleGeometry {
  center: Point;
  r: number;
  /** θ = 0'daki x yüzü */
  ref: Point;
  /** x′ ve y′ yüzleri: çapın iki ucu */
  x: Point;
  y: Point;
  /** Noktanın yönü [rad, tuval açısı: saat yönünde artı] ve başlangıcınki */
  refAngle: number;
}

export function circleGeometry(l: Layout, stress: PlaneStress, theta: number): CircleGeometry {
  const { center, radius } = mohrCircle(stress);
  const { sigmaN, sigmaT, tau } = rotateStress(stress, theta);
  return {
    center: onCircle(l, center, 0),
    r: radius * l.s,
    ref: onCircle(l, stress.sx, stress.txy),
    x: onCircle(l, sigmaN, tau),
    y: onCircle(l, sigmaT, -tau),
    refAngle: Math.atan2(stress.txy, stress.sx - center),
  };
}
