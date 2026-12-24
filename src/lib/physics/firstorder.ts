/**
 * Birinci mertebe sistemin basamak cevabı. Örnek, 20 °C'den suya birden daldırılan çubuk termometredir.
 *
 *   τ·y′ = r − y,  y(0) = 0   →   y = r·(1 − e^(−t/τ)),   kalan fark r − y = r·e^(−t/τ)
 *
 * y çıkışın BAŞLANGIÇTAN sapmasıdır (T − T₀), r basamağın boyu (T_s − T₀); kazanç 1'dir. Dersin öbür sayfaları
 * aynı simgeleri kullanır (`physics/pid.ts`). Sıcaklıklar °C, süreler s, hızlar °C/s cinsindendir.
 */
export const START_TEMP = 20;

/** Yolun `time` anına kadar alınan payı (0-1). Yalnızca t/τ'ya bağlıdır, basamağın boyuna değil. */
export function shareAt(time: number, tau: number): number {
  if (!Number.isFinite(tau) || tau <= 0) throw new RangeError(`firstorder: τ > 0 olmalı (gelen: ${tau})`);
  if (!Number.isFinite(time) || time < 0) throw new RangeError(`firstorder: t ≥ 0 olmalı (gelen: ${time})`);
  return -Math.expm1(-time / tau);
}

/** Yolun `share` payının (0-1) alındığı an [s]; yarısı için τ·ln 2. */
export const timeOf = (share: number, tau: number): number => -tau * Math.log1p(-share);

export interface Response {
  /** Termometrenin sıcaklığı [°C] */
  temp: number;
  /** Yolun alınan payı (0-1) */
  share: number;
  /** Suyun sıcaklığına kalan fark, r − y [°C] */
  remaining: number;
  /** O andaki değişim hızı, (r − y)/τ [°C/s] */
  rate: number;
  /** Başlangıç teğetinin eğimi, r/τ [°C/s] */
  initialRate: number;
}

export function respond(water: number, tau: number, time: number): Response {
  if (!Number.isFinite(water)) throw new RangeError(`firstorder: suyun sıcaklığı sayı olmalı (gelen: ${water})`);
  const share = shareAt(time, tau);
  const step = water - START_TEMP;
  const remaining = step * (1 - share);
  return { temp: START_TEMP + step * share, share, remaining, rate: remaining / tau, initialRate: step / tau };
}
