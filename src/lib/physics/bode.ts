/**
 * Birinci mertebe alçak geçiren sistemin KALICI REJİMDEKİ frekans cevabı. `stages` (n) tane aynı sistem art arda,
 * birbirini etkilemeden bağlıdır:
 *
 *   τ·y′ + y = u,   u = A·sin ωt   →   y = M·A·sin(ωt + φ)
 *   M = (1 + (ω/ωₖ)²)^(−n/2),   φ = −n·arctan(ω/ωₖ),   ωₖ = 1/τ
 *
 * u giriş, y çıkış, M genlik oranı, ωₖ köşe frekansıdır; kazanç 1'dir. φ eksiyse çıkış geridedir (`resonance.ts` aynı
 * gecikmeyi artı yazar). Geçici cevap, rezonans ve sıfırlar modelin dışındadır. ω ve ωₖ rad/s, açılar radyandır.
 */
export interface LowPass {
  /** Köşe frekansı ωₖ [rad/s] */
  corner: number;
  /** Art arda bağlı aynı sistem sayısı, n */
  stages: number;
}

/** Köşeye göre frekans, ω/ωₖ. */
function relative(omega: number, { corner, stages }: LowPass): number {
  if (!Number.isFinite(omega) || omega < 0) throw new RangeError(`bode: ω ≥ 0 olmalı (gelen: ${omega})`);
  if (!Number.isFinite(corner) || corner <= 0) throw new RangeError(`bode: ωₖ > 0 olmalı (gelen: ${corner})`);
  if (!Number.isInteger(stages) || stages < 1) throw new RangeError(`bode: n bir ya da daha büyük tam sayı olmalı (gelen: ${stages})`);
  return omega / corner;
}

/** Genlik oranı M: çıkışın genliği / girişin genliği. */
export const amplitudeRatio = (omega: number, system: LowPass): number => (1 + relative(omega, system) ** 2) ** (-system.stages / 2);

/** Faz φ [rad]: 0 ile −n·π/2 arasında; eksi, çıkış geride demektir. */
export const phaseShift = (omega: number, system: LowPass): number => -system.stages * Math.atan(relative(omega, system));

/** Bir genlik oranının desibel karşılığı: 20·log₁₀ M. */
export const decibels = (ratio: number): number => 20 * Math.log10(ratio);

/** Köşeli (iki doğru parçalı) yaklaşık çizim [dB]: köşeye kadar 0, sonra her on kat frekansta 20·n dB iner. */
export const straightLine = (omega: number, system: LowPass): number => Math.min(0, -20 * system.stages * Math.log10(relative(omega, system)));
