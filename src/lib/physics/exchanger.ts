/**
 * İki akımlı ısı değiştirici: sürekli rejim, dışarıya kayıp yok, faz değişimi yok; U ve özgül ısılar sabittir.
 * Yer, sıcak akımın girdiği uçtan ölçülen ısı geçiş alanıdır [m²]: aynı yönlü akışta soğuk akım da bu uçtan girer,
 * ters akışta bu uçtan çıkar. Fark her yerde sıcak eksi soğuktur.
 */
export type Arrangement = 'parallel' | 'counter';

export interface Exchanger {
  /** Giriş sıcaklıkları [°C] */
  hotIn: number;
  coldIn: number;
  /** Isı sığası debileri C = ṁ·c [W/K] */
  hotRate: number;
  coldRate: number;
  /** Toplam ısı geçiş katsayısı U [W/(m²·K)] */
  u: number;
  /** Isı geçiş alanı A [m²] */
  area: number;
}

/** Küçük ısı sığası debisi C_min [W/K] */
const smaller = ({ hotRate, coldRate }: Exchanger): number => Math.min(hotRate, coldRate);

/** Geçiş birimi sayısı: NTU = U·A/C_min */
export const transferUnits = (x: Exchanger): number => (x.u * x.area) / smaller(x);

/** Etkenlik ε = Q/Q_max; `ratio` = C_min/C_maks (0 ile 1 arası) */
export function effectiveness(kind: Arrangement, ntu: number, ratio: number): number {
  if (!(ntu >= 0) || !(ratio >= 0 && ratio <= 1)) throw new RangeError(`exchanger: NTU ≥ 0 ve 0 ≤ C_r ≤ 1 olmalı (gelen: ${ntu}, ${ratio})`);
  if (kind === 'parallel') return -Math.expm1(-ntu * (1 + ratio)) / (1 + ratio);
  // C_r = 1'de kapalı formül 0/0 olur; sınırı NTU/(1 + NTU)'dur.
  if (1 - ratio < 1e-9) return ntu / (1 + ntu);
  const left = Math.exp(-ntu * (1 - ratio));
  return (1 - left) / (1 - ratio * left);
}

/** Uçlardaki iki farkın logaritmik ortalaması; farklar eşitse o fark. */
export function logMean(a: number, b: number): number {
  if (!(a > 0) || !(b > 0)) throw new RangeError(`exchanger: uç farkları artı olmalı (gelen: ${a}, ${b})`);
  // Birbirine çok yakın farklarda kesir yuvarlamaya yenilir; orada yarı toplam aynı sayıdır.
  return Math.abs(a - b) < 1e-6 * a ? (a + b) / 2 : (a - b) / Math.log(a / b);
}

interface Outcome {
  /** Geçen ısı Q [W] */
  heat: number;
  effectiveness: number;
  /** Çıkış sıcaklıkları [°C] */
  hotOut: number;
  coldOut: number;
  /** Sıcak akımın girdiği uçtaki ve çıktığı uçtaki fark [°C] */
  ends: readonly [inlet: number, outlet: number];
}

/** Çıkışlar, yalnızca girişlerden ve alandan (ε-NTU). */
export function solveExchanger(kind: Arrangement, x: Exchanger): Outcome {
  const share = effectiveness(kind, transferUnits(x), smaller(x) / Math.max(x.hotRate, x.coldRate));
  const heat = share * smaller(x) * (x.hotIn - x.coldIn);
  const hotOut = x.hotIn - heat / x.hotRate;
  const coldOut = x.coldIn + heat / x.coldRate;
  return { heat, effectiveness: share, hotOut, coldOut, ends: kind === 'parallel' ? [x.hotIn - x.coldIn, hotOut - coldOut] : [x.hotIn - coldOut, hotOut - x.coldIn] };
}

interface Temperatures {
  hot: number;
  cold: number;
}

/** Yol boyunca iki akımın sıcaklığı: `at` = sıcak akımın girdiği uçtan o yere kadarki alan [m²]. */
export function temperaturesAlong(kind: Arrangement, x: Exchanger): (at: number) => Temperatures {
  const { ends, coldOut } = solveExchanger(kind, x);
  const [start, sign] = kind === 'parallel' ? [x.coldIn, 1] : [coldOut, -1];
  // Fark üstel değişir: d(ΔT)/dA = −U·P·ΔT, P = 1/C_sıcak ± 1/C_soğuk. Eşit C'li ters akışta P = 0, fark sabittir.
  const fall = x.u * (1 / x.hotRate + sign / x.coldRate);
  return (at) => {
    const passed = Math.abs(fall * x.area) < 1e-9 ? x.u * ends[0] * at : (-x.u * ends[0] * Math.expm1(-fall * at)) / fall;
    return { hot: x.hotIn - passed / x.hotRate, cold: start + (sign * passed) / x.coldRate };
  };
}
