/**
 * Düzlemde bir yolda giden nokta ve onu izleyen, yerinde duran gözlemci (radar). Yol: 80 m düz, sonra sola
 * 40 m yarıçaplı çeyrek daire. İvme tek bir vektördür: a = v̇·e_t + (v²/ρ)·e_n. Kutupsal bileşenler onun radara
 * bağlı eksenlerdeki izdüşümüdür: a_r = r̈ − r·θ̇², a_θ = r·θ̈ + 2·ṙ·θ̇; r̈ bu yüzden a_r + r·θ̇²'dir.
 * Açılar ve dönme saat yönünün tersine artıdır.
 */
export type Vec = readonly [x: number, y: number];

/** Düz parçanın boyu [m]: x = −40 m'den x = 40 m'ye, y = 0 üstünde. */
export const STRAIGHT = 80;
/** Virajın eğrilik yarıçapı [m] ve merkezi */
export const BEND_RADIUS = 40;
export const BEND_CENTER: Vec = [STRAIGHT / 2, BEND_RADIUS];
/** Radarın yeri [m]: düz parçanın ortasının 20 m solunda, virajla aynı yanda */
export const RADAR: Vec = [0, 20];

const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1];
/** Vektörün saat yönünün tersine 90° çevrilmişi */
const quarterTurn = ([x, y]: Vec): Vec => [-y, x];

export interface PathPoint {
  at: Vec;
  /** Gidiş yönünde (e_t) ve onun solunda, virajın içine (e_n) birim vektörler */
  tangent: Vec;
  normal: Vec;
  /** 1/ρ [1/m]; düz yolda 0 */
  curvature: number;
}

/** Yolun başından `s` metre ilerideki nokta. Düz parçanın sonu (s = 80 m) düz sayılır; viraj ondan sonra başlar. */
export function pathAt(s: number): PathPoint {
  if (s <= STRAIGHT) return { at: [s - STRAIGHT / 2, 0], tangent: [1, 0], normal: [0, 1], curvature: 0 };
  const turned = (s - STRAIGHT) / BEND_RADIUS;
  const tangent: Vec = [Math.cos(turned), Math.sin(turned)];
  const normal = quarterTurn(tangent);
  return {
    at: [BEND_CENTER[0] - BEND_RADIUS * normal[0], BEND_CENTER[1] - BEND_RADIUS * normal[1]],
    tangent,
    normal,
    curvature: 1 / BEND_RADIUS,
  };
}

/** Normal ivme [m/s²]: v²/ρ. Hiç eksi olmaz, hep virajın içine bakar; düz yolda (eğrilik 0) sıfırdır. */
export const normalAcceleration = (v: number, curvature: number): number => v * v * curvature;

export interface Motion extends PathPoint {
  /** Radardan dışa (e_r) ve θ'nın arttığı yöne (e_θ) birim vektörler */
  out: Vec;
  across: Vec;
  /** r [m], ṙ [m/s] ve ω = θ̇ [rad/s] */
  r: number;
  rDot: number;
  omega: number;
  /** İvme vektörü [m/s²] ve büyüklüğü */
  acceleration: Vec;
  total: number;
  /** Yola göre ikinci bileşen (ilki verilen teğetsel ivmedir) ve radara göre iki bileşen [m/s²] */
  normalPart: number;
  radial: number;
  transverse: number;
  /** r·θ̇² [m/s²] ve r̈ = a_r + r·θ̇² [m/s²] */
  spin: number;
  rDotDot: number;
}

/** Yolun `s` noktasında `v` süratiyle giden ve teğetsel ivmesi `tangential` olan arabanın o anki hareketi. */
export function motionAt(s: number, v: number, tangential: number): Motion {
  const point = pathAt(s);
  const { at, tangent, normal, curvature } = point;
  const normalPart = normalAcceleration(v, curvature);
  const acceleration: Vec = [
    tangential * tangent[0] + normalPart * normal[0],
    tangential * tangent[1] + normalPart * normal[1],
  ];
  const sight: Vec = [at[0] - RADAR[0], at[1] - RADAR[1]];
  const r = Math.hypot(...sight);
  const out: Vec = [sight[0] / r, sight[1] / r];
  const across = quarterTurn(out);
  const omega = (v * dot(tangent, across)) / r;
  const radial = dot(acceleration, out);
  const spin = r * omega * omega;
  return {
    ...point,
    out,
    across,
    r,
    rDot: v * dot(tangent, out),
    omega,
    acceleration,
    total: Math.hypot(...acceleration),
    normalPart,
    radial,
    transverse: dot(acceleration, across),
    spin,
    rDotDot: radial + spin,
  };
}
