import { FLUIDS } from './fluids';

/**
 * Simetrik bir kanat kesitinin taşıması ve üst yüzündeki akışın ayrılması. Akış iki boyutlu ve durağandır; açı
 * değişince ayrılma hemen yerini alır (gecikme ve histerezis yoktur).
 *
 * Taşıma katsayısı, ayrılma noktasından sonrası ölü sayılan levhanın bağıntısıdır (Kirchhoff):
 *
 *   c_l = 2πα·[(1 + √(x_a/c))/2]²      (α radyan)
 *
 * Akış bütünüyle yapışıkken (x_a = c) ince kanat sonucu 2πα çıkar, burunda koparsa (x_a = 0) dörtte biri kalır.
 * Ayrılma noktasının açıya bağlılığı Beddoes-Leishman modelinin üstel biçimidir; katsayıları temsilîdir. Yalnızca
 * açıya bağlıdır: hızdan bağımsızlığı modelin varsayımıdır, sonucu değil.
 */

/** Veter c [m] ve havanın yoğunluğu [kg/m³] */
export const CHORD = 1;
export const AIR_DENSITY = FLUIDS.air.density;
/** Taşınacak ağırlık W′, açıklığın metresi başına [N/m] */
export const WEIGHT = 1000;
/** Kritik hücum açısı [°]: taşıma katsayısının en büyük olduğu açı */
export const CRITICAL_ANGLE = 15;
/** Üst yüzdeki yün ipliklerin yeri, hücum kenarından veterin payı olarak */
export const TUFTS: readonly number[] = Array.from({ length: 10 }, (_, i) => (5 + 10 * i) / 100);

/** Ayrılma noktası x_a/c: 1 firar kenarı, 0 burun. İki kol kritik açıda 0,70'te buluşur. */
export const separationPoint = (angle: number): number =>
  angle <= CRITICAL_ANGLE ? 1 - 0.3 * Math.exp((angle - CRITICAL_ANGLE) / 3) : 0.04 + 0.66 * Math.exp((CRITICAL_ANGLE - angle) / 2.3);

/** İplik ayrılma noktasının ardındaysa ayaktadır. */
export const isRaised = (tuft: number, angle: number): boolean => tuft > separationPoint(angle);
export const raisedTufts = (angle: number): number => TUFTS.filter((tuft) => isRaised(tuft, angle)).length;

/** Kirchhoff bağıntısı: hücum açısı [°] ve ayrılma noktası (x_a/c) verilince taşıma katsayısı */
export const kirchhoffLift = (angle: number, separation: number): number =>
  2 * Math.PI * ((angle * Math.PI) / 180) * ((1 + Math.sqrt(separation)) / 2) ** 2;

/** Taşıma katsayısı c_l */
export const liftCoefficient = (angle: number): number => kirchhoffLift(angle, separationPoint(angle));

/** Dinamik basınç ½ρV² [Pa] */
export const dynamicPressure = (speed: number): number => (AIR_DENSITY * speed ** 2) / 2;

/** Açıklığın metresi başına taşıma L′ [N/m] */
export const liftPerSpan = (angle: number, speed: number): number => dynamicPressure(speed) * CHORD * liftCoefficient(angle);

/** Bu açıda ağırlığı taşıyan hız [m/s]; taşımayan açıda (0°) sonsuzdur. En küçüğü kritik açıdadır: perdövites hızı. */
export const carryingSpeed = (angle: number): number => Math.sqrt((2 * WEIGHT) / (AIR_DENSITY * CHORD * liftCoefficient(angle)));
