/**
 * Daire kesitli milin burulması. Kesitler düz kalır, yarıçaplar düz kalır, malzeme elastiktir; uçlardan uzak bir
 * kesite bakılır. Bütün büyüklükler SI birimindedir. Tork artıdır: kesite dışarıdan bakınca saat yönünün tersine döndürür.
 */

/** Milin boyu [m] */
export const LENGTH = 1;
/** Çeliğin kayma modülü [Pa] ve yoğunluğu [kg/m³] */
export const SHEAR_MODULUS = 80e9;
export const DENSITY = 7850;

export interface Section {
  /** Dış çap [m] */
  d: number;
  /** İç çapın dış çapa oranı (0-1); 0 dolu mildir */
  k: number;
}
export interface Shaft extends Section {
  /** Tork [N·m] */
  torque: number;
}

/** Kutupsal atalet momenti [m⁴]: π·d⁴(1 − k⁴)/32 */
export const polarMoment = ({ d, k }: Section): number => (Math.PI * d ** 4 * (1 - k ** 4)) / 32;

/** Merkezden `r` [m] uzaktaki kayma gerilmesi [Pa]: T·r/J. Delikte ve milin dışında malzeme yoktur, gerilme de yoktur. */
export function shearAt(shaft: Shaft, r: number): number {
  const outer = shaft.d / 2;
  // Yüzeylerin kendisi malzemedir; kayan nokta artığı onları dışarıda bırakmasın.
  const slack = 1e-9 * outer;
  if (r > outer + slack || r < shaft.k * outer - slack) return 0;
  return (shaft.torque * r) / polarMoment(shaft);
}

/** En büyük kayma gerilmesi [Pa]: dış yüzeydeki değer */
export const maxShear = (shaft: Shaft): number => shearAt(shaft, shaft.d / 2);

/** İki ucun birbirine göre dönme açısı [rad]: T·L/(G·J) */
export const twistOf = (shaft: Shaft, length = LENGTH): number => (shaft.torque * length) / (SHEAR_MODULUS * polarMoment(shaft));

/** Milin kütlesi [kg] */
export const massOf = ({ d, k }: Section): number => (DENSITY * LENGTH * Math.PI * d ** 2 * (1 - k ** 2)) / 4;

/**
 * Dolu milin göbeğinin payları: merkezden, dış yarıçapın `x` katı uzağa kadar olan bölüm. Kütle alanla (x²),
 * taşınan tork ise ∫r³dr ile (x⁴) büyür.
 */
export const massWithin = (x: number): number => x ** 2;
export const torqueWithin = (x: number): number => x ** 4;
