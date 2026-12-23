import { amplitudeRatio, phaseAngle, type ResonanceInput } from './resonance';

/**
 * Taban uyarımı: yaylı ve sönümleyicili ayaklar üstündeki cihaz, düşey ve harmonik sarsılan zemin. KALICI REJİM:
 * y = Y·cos ωt;  m·x″ + c·(x′ − y′) + k·(x − y) = 0  →  x = X·cos(ωt − ψ). İkisi de denge konumundan, yukarı artı.
 *
 * Sağa geçen k·y + c·y′ terimi, genliği kY·√(1 + (2ζr)²) olan bir zorlama kuvvetidir. Bu yüzden iletilebilirlik
 * T = X/Y, Rezonans sayfasının genlik oranı M ile bu kökün çarpımıdır. Aynı oran, sabit zemindeki makinenin zemine
 * ilettiği kuvvetin makineyi zorlayan kuvvete oranıdır. r = ω/ωₙ ve ζ = c/(2√(km)) Rezonans sayfasındakilerdir.
 */

/** Yalıtımın başladığı frekans oranı: burada T her sönümde 1'dir. */
export const ISOLATION_LIMIT = Math.SQRT2;

/** İletilebilirlik T = X/Y = √(1 + (2ζr)²) / √((1 − r²)² + (2ζr)²). */
export const transmissibility = ({ r, zeta }: ResonanceInput): number =>
  amplitudeRatio({ r, zeta }) * Math.hypot(1, 2 * zeta * r);

/** Cihazın zeminden geri kalışı ψ [rad], 0..π: kütlenin kuvvete göre fazından, kuvvetin zemine göre öne geçişi çıkar. */
export const baseLag = ({ r, zeta }: ResonanceInput): number => phaseAngle({ r, zeta }) - Math.atan(2 * zeta * r);

/** Yalıtım koşulu r > √2. T'ye değil r'ye bakar: sınırın hemen altında yuvarlanmış T de "1,00" yazar. */
export const isolates = (r: number): boolean => r > ISOLATION_LIMIT;

/** İletilebilirlik eğrisinin tepesi. Her sönümde vardır ve r = 1'in solundadır. */
export function transmissibilityPeak(zeta: number): { r: number; ratio: number } {
  // dT²/d(r²) = 0:  2ζ²r⁴ + r² − 1 = 0. Kökün bu yazımı küçük ζ'da sıfıra bölünmez.
  const r = Math.sqrt(2 / (1 + Math.sqrt(1 + 8 * zeta * zeta)));
  return { r, ratio: transmissibility({ r, zeta }) };
}
