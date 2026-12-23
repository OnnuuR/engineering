/**
 * İdeal Otto ve ideal Diesel çevrimi, soğuk hava standardıyla: 1 kg hava, ideal gaz, sabit özgül ısılar. Sıkıştırma ve
 * genişleme izentropiktir; ısı Otto'da sabit hacimde, Diesel'de sabit basınçta alınır, ikisinde de sabit hacimde atılır.
 *
 * Birimler: sıcaklık K, basınç kPa, özgül hacim m³/kg, ısı ve iş kJ/kg (1 kPa·m³ = 1 kJ).
 */
export const AIR = { gamma: 1.4, cv: 0.718, t1: 300, p1: 100 } as const;
const CP = AIR.gamma * AIR.cv;
/** Alt ölü noktadaki özgül hacim: Pv = RT, R = cp − cv */
export const V_MAX = ((CP - AIR.cv) * AIR.t1) / AIR.p1;

export type CycleKind = 'otto' | 'diesel';

export interface CycleInput {
  /** Sıkıştırma oranı: en büyük hacim / en küçük hacim */
  r: number;
  /** Alınan ısı [kJ/kg] */
  q: number;
}

export interface GasState {
  v: number;
  p: number;
  t: number;
}

export interface CycleResult {
  /** Köşeler: 1 alt ölü nokta, 2 sıkıştırmanın sonu, 3 ısı almanın sonu, 4 genişlemenin sonu */
  corners: readonly [GasState, GasState, GasState, GasState];
  /** Kesme oranı v₃/v₂; Otto'da hacim değişmez, oran 1'dir */
  cutoff: number;
  qout: number;
  w: number;
  /** Isıl verim, 0-1 */
  efficiency: number;
}

export function solveCycle(kind: CycleKind, { r, q }: CycleInput): CycleResult {
  if (!(r > 1) || !(q > 0) || !Number.isFinite(r + q)) throw new RangeError(`ottodiesel: r > 1 ve q > 0 olmalı (r=${r}, q=${q})`);
  const { gamma, cv, t1, p1 } = AIR;
  const t2 = t1 * r ** (gamma - 1);
  const p2 = p1 * r ** gamma;
  const v2 = V_MAX / r;
  const t3 = t2 + q / (kind === 'otto' ? cv : CP);
  const cutoff = kind === 'otto' ? 1 : t3 / t2;
  const p3 = kind === 'otto' ? (p2 * t3) / t2 : p2;
  const t4 = t3 * (cutoff / r) ** (gamma - 1);
  const qout = cv * (t4 - t1);
  return {
    corners: [
      { v: V_MAX, p: p1, t: t1 },
      { v: v2, p: p2, t: t2 },
      { v: v2 * cutoff, p: p3, t: t3 },
      { v: V_MAX, p: (p1 * t4) / t1, t: t4 },
    ],
    cutoff,
    qout,
    w: q - qout,
    efficiency: (q - qout) / q,
  };
}

/** P-v düzleminde bir nokta: özgül hacim [m³/kg], basınç [kPa] */
export type Point = readonly [v: number, p: number];

/** İzentropik eğri: P·v^γ sabit. Noktalar eşit hacim oranlarıyla dizilir; dik kısımda da sık kalırlar. */
function isentrope(from: GasState, to: GasState, steps = 48): Point[] {
  return Array.from({ length: steps + 1 }, (_, i): Point => {
    const v = from.v * (to.v / from.v) ** (i / steps);
    return [v, from.p * (from.v / v) ** AIR.gamma];
  });
}

/** Sıkıştırma ve genişleme eğrileri; ısının alındığı ve atıldığı düz kenarlar köşelerden çizilir. */
export function cycleCurves({ corners: [c1, c2, c3, c4] }: CycleResult): { compression: Point[]; expansion: Point[] } {
  return { compression: isentrope(c1, c2), expansion: isentrope(c3, c4) };
}
