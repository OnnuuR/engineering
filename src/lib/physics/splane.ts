import { SETTLE_BAND, stepAt, stepRateAt, type SecondOrder } from './secondorder';

/**
 * Bir eşlenik kutup çifti ve en çok bir gerçek sıfırı olan sistemin birim basamak cevabı:
 *
 *   G(s) = ωₙ²(1 − s/z) / ((s − σ)² + ω_d²),   ωₙ² = σ² + ω_d²
 *
 * Kutuplar s = σ ± jω_d'dedir; σ gerçek kısmın KENDİSİDİR (solda eksi). Kararlı sistemde son değer 1'dir. Sıfırın yeri
 * z yerine tersi (1/z) tutulur: 0, "sıfır yok" demektir ve z sonsuzdan geçerken cevap kesintisiz değişir.
 *
 * Sıfırsız cevap y₀ ikinci mertebe modelindendir (ζ = −σ/ωₙ); s ile çarpmak türev almak olduğundan y = y₀ − y₀′/z:
 *
 *   y = 1 − e^(σt)·(cos ω_d·t + B·sin ω_d·t),   B = (ωₙ²/z − σ)/ω_d
 */
export interface PoleZero {
  /** Kutupların gerçek kısmı [rad/s] */
  sigma: number;
  /** Kutupların sanal kısmı, ω_d > 0 [rad/s] */
  omega: number;
  /** Sıfırın yerinin tersi, 1/z [s]; sıfır yoksa 0 */
  inverse: number;
}

function check({ sigma, omega, inverse }: PoleZero): void {
  if (!Number.isFinite(sigma)) throw new RangeError(`splane: σ sonlu olmalı (gelen: ${sigma})`);
  if (!Number.isFinite(omega) || omega <= 0) throw new RangeError(`splane: ω_d > 0 olmalı (gelen: ${omega})`);
  if (!Number.isFinite(inverse)) throw new RangeError(`splane: 1/z sonlu olmalı (gelen: ${inverse})`);
}

/** Sıfır silinirse kalan ikinci mertebe sistem: aynı kutuplar */
function bare(system: PoleZero): SecondOrder {
  check(system);
  const omega = Math.hypot(system.sigma, system.omega);
  return { zeta: -system.sigma / omega, omega };
}

/** Birim basamak cevabı */
export function responseAt(system: PoleZero, time: number): number {
  const poles = bare(system);
  return stepAt(poles, time) - system.inverse * stepRateAt(poles, time);
}

/** Aynı kutupların sıfırsız cevabı, y₀ */
export const bareResponseAt = (system: PoleZero, time: number): number => stepAt(bare(system), time);

/** Sıfırın yeri z [rad/s]; sıfır yoksa `null` */
export const zeroOf = ({ inverse }: PoleZero): number | null => (inverse === 0 ? null : 1 / inverse);

/** Salınımın periyodu [s]: 2π/ω_d */
export const periodOf = ({ omega }: PoleZero): number => (2 * Math.PI) / omega;

/** Zarfın zaman sabiti [s]: %37'sine inmesi için geçen süre, 1/|σ|. Zarf daralmıyorsa (σ ≥ 0) `null` */
export const timeConstantOf = ({ sigma }: PoleZero): number | null => (sigma < 0 ? -1 / sigma : null);

/** Zarfın iki katına çıkma süresi [s]: ln 2/σ. Zarf açılmıyorsa (σ ≤ 0) `null` */
export const doublingTimeOf = ({ sigma }: PoleZero): number | null => (sigma > 0 ? Math.LN2 / sigma : null);

/** y − 1 = −boy·e^(σt)·cos(ω_d·t − evre) yazımının boyu ve evresi */
function swing(system: PoleZero): { size: number; phase: number } {
  check(system);
  const { sigma, omega, inverse } = system;
  const sine = (inverse * (sigma ** 2 + omega ** 2) - sigma) / omega;
  return { size: Math.hypot(1, sine), phase: Math.atan2(sine, 1) };
}

/** Zarfın yarı genişliği: salınım hep 1 ± zarf arasındadır. Sıfır yalnızca t = 0'daki boyunu değiştirir, üssünü değil. */
export const envelopeAt = (system: PoleZero, time: number): number => swing(system).size * Math.exp(system.sigma * time);

/** Cevabın ilk uç anı [s]: eğimin ilk sıfırlandığı yer; öbür uçlar yarım dönem arayla gelir. */
function firstTurn(system: PoleZero): number {
  const angle = swing(system).phase + Math.atan2(system.sigma, system.omega);
  return (angle > 1e-9 ? angle : angle + Math.PI) / system.omega;
}

/**
 * Ters başlangıç: sıfır sağdaysa (z > 0) cevap önce aşağı iner. İlk dibin anı ve 0'ın ne kadar altında olduğu;
 * sıfır solda ya da yoksa `null`.
 */
export function reversedStart(system: PoleZero): { time: number; depth: number } | null {
  check(system);
  if (system.inverse <= 0) return null;
  const time = firstTurn(system);
  return { time, depth: -responseAt(system, time) };
}

/**
 * Oturma süresi [s]: cevabın son değerin ±%2 bandına SON girişi; kararsızken (σ ≥ 0) `null`. Bandın dışında kalan son
 * uçtan bir sonraki uca kadar cevap tek yönde gider: banda o aralıkta bir kez girer (`secondorder.ts` ile aynı yol).
 */
export function settlingTimeOf(system: PoleZero): number | null {
  check(system);
  if (system.sigma >= 0) return null;
  const outside = (time: number): boolean => Math.abs(responseAt(system, time) - 1) > SETTLE_BAND;
  const half = Math.PI / system.omega;
  let from = 0;
  let to = firstTurn(system);
  while (outside(to)) [from, to] = [to, to + half];
  // Uçların boyu her yarım dönemde e^(σ·yarım dönem) ile çarpılır: içeride kalan ilk uçtan sonrakiler de içeridedir.
  for (let i = 0; i < 50; i++) {
    const middle = (from + to) / 2;
    if (outside(middle)) from = middle;
    else to = middle;
  }
  return to;
}
