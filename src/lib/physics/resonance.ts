/**
 * Harmonik kuvvetle zorlanan tek serbestlik dereceli kütle-yay-sönümleyici, KALICI REJİM:
 * m·x″ + c·x′ + k·x = F₀·cos ωt  →  x = X·cos(ωt − φ).
 *
 * Boyutsuz büyüklükler: r = ω/ωₙ (ωₙ = √(k/m)), ζ = c/(2√(km)), M = X/(F₀/k). Geçici rejim, taban
 * uyarımı ve dönen dengesizlik (kuvveti ω² ile büyür) modelin dışındadır. ζ = 0'da r = 1'in kalıcı
 * rejimi yoktur; işlevler ζ > 0 ister.
 */
export interface ResonanceInput {
  /** Frekans oranı ω/ωₙ, r ≥ 0 */
  r: number;
  /** Sönüm oranı, ζ > 0 */
  zeta: number;
}

function check({ r, zeta }: ResonanceInput): void {
  if (!Number.isFinite(r) || r < 0) throw new RangeError(`resonance: r ≥ 0 olmalı (gelen: ${r})`);
  if (!Number.isFinite(zeta) || zeta <= 0) throw new RangeError(`resonance: ζ > 0 olmalı (gelen: ${zeta})`);
}

/** Genlik oranı M = X/(F₀/k). */
export function amplitudeRatio(input: ResonanceInput): number {
  check(input);
  const { r, zeta } = input;
  return 1 / Math.hypot(1 - r * r, 2 * zeta * r);
}

/** Faz açısı φ [rad], 0..π: yer değiştirme kuvvetin bu kadar gerisindedir. */
export function phaseAngle(input: ResonanceInput): number {
  check(input);
  const { r, zeta } = input;
  return Math.atan2(2 * zeta * r, 1 - r * r);
}

/** r = 1'deki genlik oranı 1/(2ζ). */
export const resonantRatio = (zeta: number): number => 1 / (2 * zeta);

/** Genlik eğrisinin r > 0'daki tepesi; ζ ≥ 1/√2 ise eğri baştan beri düşer, tepe yoktur (`null`). */
export function amplitudePeak(zeta: number): { r: number; ratio: number } | null {
  check({ r: 0, zeta });
  const square = 1 - 2 * zeta * zeta;
  // 1/√2'nin kayan nokta artığı tepe sayılmaz.
  if (square <= 1e-12) return null;
  return { r: Math.sqrt(square), ratio: 1 / (2 * zeta * Math.sqrt(1 - zeta * zeta)) };
}
