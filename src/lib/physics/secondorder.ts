/**
 * İkinci mertebe sistemin basamak cevabı:
 *
 *   y″ + 2ζωₙ·y′ + ωₙ²·y = ωₙ²·r,   y(0) = y′(0) = 0
 *
 * y çıkışın BAŞLANGIÇTAN sapması, r basamağın boyu, ζ sönüm oranı, ωₙ doğal açısal frekanstır [rad/s]; kazanç 1'dir
 * (simgeler `physics/firstorder.ts` ile ortak). Sistem doğrusal olduğundan işlevler basamağın PAYINI verir: r = 1.
 *
 *   ζ < 1:  y = 1 − e^(−ζωₙt)·(cos ω_d·t + (ζωₙ/ω_d)·sin ω_d·t),   ω_d = ωₙ√(1 − ζ²)
 *   ζ = 1:  y = 1 − e^(−ωₙt)·(1 + ωₙt)
 *   ζ > 1:  y = 1 − iki üstelin toplamı; kökler ωₙ(ζ ∓ √(ζ² − 1))
 *
 * Zaman yalnızca ωₙt çarpımıyla girer: ωₙ eğriyi yatayda ölçekler, biçimini ζ belirler.
 */
export interface SecondOrder {
  /** Sönüm oranı; −1 ile 0 arasında kapalı biçim büyüyen (kararsız) salınımı verir */
  zeta: number;
  /** Doğal açısal frekans [rad/s] */
  omega: number;
}

function check({ zeta, omega }: SecondOrder, least: number): void {
  if (!Number.isFinite(zeta) || zeta <= least) throw new RangeError(`secondorder: ζ > ${least} olmalı (gelen: ${zeta})`);
  if (!Number.isFinite(omega) || omega <= 0) throw new RangeError(`secondorder: ωₙ > 0 olmalı (gelen: ${omega})`);
}

/** Birim basamak cevabı ve ωₙt'ye göre türevi, x = ωₙt'nin işlevi olarak. */
function shape(zeta: number, x: number): { y: number; slope: number } {
  if (zeta < 1) {
    const beta = Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * x);
    return { y: 1 - decay * (Math.cos(beta * x) + (zeta / beta) * Math.sin(beta * x)), slope: (decay * Math.sin(beta * x)) / beta };
  }
  if (zeta === 1) return { y: 1 - Math.exp(-x) * (1 + x), slope: x * Math.exp(-x) };
  const beta = Math.sqrt(zeta * zeta - 1);
  const slow = Math.exp(-(zeta - beta) * x);
  const fast = Math.exp(-(zeta + beta) * x);
  return { y: 1 - ((beta + zeta) * slow + (beta - zeta) * fast) / (2 * beta), slope: (slow - fast) / (2 * beta) };
}

/** Birim basamağın `time` anındaki cevabı (0'dan başlar, sönümlü sistemde 1'e oturur). */
export function stepAt(system: SecondOrder, time: number): number {
  check(system, -1);
  if (!Number.isFinite(time) || time < 0) throw new RangeError(`secondorder: t ≥ 0 olmalı (gelen: ${time})`);
  return shape(system.zeta, system.omega * time).y;
}

/** Aynı cevabın değişim hızı [1/s]. */
export function stepRateAt(system: SecondOrder, time: number): number {
  check(system, -1);
  if (!Number.isFinite(time) || time < 0) throw new RangeError(`secondorder: t ≥ 0 olmalı (gelen: ${time})`);
  return system.omega * shape(system.zeta, system.omega * time).slope;
}

/** Aşım: tepenin son değeri geçtiği pay (0-1). ζ ≥ 1 ise cevap son değeri hiç geçmez. */
export function overshoot(zeta: number): number {
  check({ zeta, omega: 1 }, 0);
  return zeta < 1 ? Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta)) : 0;
}

/** Tepe zamanı [s]: π/ω_d. ζ ≥ 1 ise tepe yoktur (`null`). */
export function peakTime(system: SecondOrder): number | null {
  check(system, 0);
  return system.zeta < 1 ? Math.PI / (system.omega * Math.sqrt(1 - system.zeta ** 2)) : null;
}

/** Oturma bandı: son değerin iki yanında, basamağın payı olarak */
export const SETTLE_BAND = 0.02;

/**
 * Oturma süresi [s]: cevabın banda SON girişi, eğriden aranarak (4/(ζωₙ) yalnızca kaba bir kestirimdir).
 *
 * Sapmanın uçları x = kπ/√(1 − ζ²) anlarındadır ve boyları e^(−ζx)'tir. Bandın dışında kalan son uçtan bir sonraki
 * uca kadar cevap tek yönde gider: banda o aralıkta bir kez girer, sonra çıkmaz. ζ ≥ 1'de uç yoktur, aralık baştan başlar.
 */
export function settlingTime(system: SecondOrder, band = SETTLE_BAND): number {
  check(system, 0);
  const { zeta, omega } = system;
  const outside = (x: number): boolean => Math.abs(shape(zeta, x).y - 1) > band;
  let from = 0;
  let to = 1;
  if (zeta < 1) {
    const gap = Math.PI / Math.sqrt(1 - zeta * zeta);
    const last = Math.ceil(Math.log(1 / band) / (zeta * gap)) - 1;
    from = last * gap;
    to = from + gap;
  } else while (outside(to)) to *= 2;
  for (let i = 0; i < 60; i++) {
    const middle = (from + to) / 2;
    if (outside(middle)) from = middle;
    else to = middle;
  }
  return to / omega;
}
