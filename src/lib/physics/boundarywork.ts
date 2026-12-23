/**
 * Sınır işi: kapalı bir silindirdeki gaz V₁'den V₂'ye yavaşça genişler ve W = ∫P dV yapar. Basınç kPa, hacim m³,
 * iş kJ'dir (1 kPa·m³ = 1 kJ). Yol üç parçadır: P₁'de genişle, sabit hacimde P₂'ye in, P₂'de genişle. Bitiş basıncı
 * ideal gazda başlangıçtaki sıcaklığa dönülen basınçtır; yolun biçimi iki ucu değiştirmez.
 */

/** Başlangıç hacmi [m³]; bütün yollar için aynıdır. */
export const V1 = 0.1;

export interface BoundaryWorkInput {
  /** Başlangıç basıncı [kPa] */
  p1: number;
  /** Bitiş hacmi [m³]; V₁'den büyük */
  v2: number;
  /** Genişlemenin P₁'de yapılan payı, 0-1 */
  f: number;
}

export interface BoundaryWorkResult {
  /** Bitiş basıncı [kPa] */
  p2: number;
  /** Basıncın düştüğü hacim [m³] */
  vm: number;
  /** Bu yolun, en üst yolun (f = 1) ve sabit sıcaklıktaki yolun işi [kJ] */
  w: number;
  wTop: number;
  wIso: number;
  /** En üst yoldan gidip bu yoldan dönen çevrimin net işi [kJ] */
  wNet: number;
}

/** P-V düzleminde bir nokta: hacim [m³], basınç [kPa] */
export type State = readonly [v: number, p: number];

export function solveBoundaryWork({ p1, v2, f }: BoundaryWorkInput): BoundaryWorkResult {
  if (!(p1 > 0) || !(v2 > V1) || !(f >= 0 && f <= 1) || !Number.isFinite(p1 + v2)) {
    throw new RangeError(`boundarywork: p1 > 0, v2 > ${V1} ve 0 ≤ f ≤ 1 olmalı (p1=${p1}, v2=${v2}, f=${f})`);
  }
  const dv = v2 - V1;
  const p2 = (p1 * V1) / v2;
  const wTop = p1 * dv;
  const w = (p2 + f * (p1 - p2)) * dv;
  return { p2, vm: V1 + f * dv, w, wTop, wIso: p1 * V1 * Math.log(v2 / V1), wNet: wTop - w };
}

/** Yolun köşeleri, gidiş sırasıyla. Uç paylarda (f = 0 ve 1) boyu sıfır olan parça da listededir. */
export function processPath(input: BoundaryWorkInput): readonly [State, State, State, State] {
  const { p2, vm } = solveBoundaryWork(input);
  return [[V1, input.p1], [vm, input.p1], [vm, p2], [input.v2, p2]];
}

/** Sabit sıcaklıktaki yolun basıncı [kPa]: ideal gazda P·V değişmez. */
export const isothermPressure = (p1: number, v: number): number => (p1 * V1) / v;
