/**
 * Kum kalıpta katılaşma: Chvorinov kuralı. Kalın duvarlı kum kalıpta ısının çıkışını kum sınırlar; döküm, hacminin
 * soğuyan yüzeyine oranının (katılaşma modülü M) karesiyle orantılı bir sürede katılaşır: t_s = B·M².
 *
 * Uzunluklar cm, süreler dk. Parça eni ve boyu sabit bir levha, besleyici boyu çapına eşit dik bir silindirdir. Bütün
 * yüzeyler soğur sayılır; ikisini bağlayan boyun hesaba girmez.
 */

/** Levhanın eni ve boyu [cm] */
export const SIDE = 20;
/** Kalıp sabiti B [dk/cm²]: çelik ve kum kalıp için temsilî. Sürelerin oranı ondan bağımsızdır. */
export const MOULD = 3;
/** Çeliğin katılaşırken küçülen hacim payı (yaklaşık) */
export const SHRINKAGE = 0.03;
/** Besleyicinin modülü, parçanınkinin en az bu katı seçilir. */
export const MARGIN = 1.2;

/** Hacim [cm³] ve kalıba değen yüzey [cm²] */
export interface Shape {
  volume: number;
  surface: number;
}

export const plate = (thickness: number): Shape => ({
  volume: SIDE ** 2 * thickness,
  surface: 2 * SIDE ** 2 + 4 * SIDE * thickness,
});

/** Boyu çapına eşit silindir: iki taban ve yan yüzey */
export const cylinder = (diameter: number): Shape => ({
  volume: (Math.PI * diameter ** 3) / 4,
  surface: (3 * Math.PI * diameter ** 2) / 2,
});

/** Katılaşma modülü M = V/A [cm]; parça yoksa 0 */
export const modulus = ({ volume, surface }: Shape): number => (surface > 0 ? volume / surface : 0);

/** Katılaşma süresi t_s = B·M² [dk] */
export const solidificationTime = (m: number): number => MOULD * m ** 2;

/** Katı payı: kabuk, geçen sürenin kareköküyle kalınlaşır. Süresi dolan parça bütünüyle katıdır. */
export const solidFraction = (elapsed: number, total: number): number => (elapsed >= total ? 1 : Math.sqrt(elapsed / total));

/** Her yüzeyden içeri aynı kalınlıkta yürüyen kabuk [cm]: levhada (20 − 2x)²(t − 2x) = (1 − f)·20²·t */
export function plateShell(thickness: number, fraction: number): number {
  const left = (1 - fraction) * SIDE ** 2 * thickness;
  let [thin, thick] = [0, thickness / 2];
  // İçte kalan sıvının hacmi x ile hep azalır: aralığı yarılayarak bulunur.
  for (let i = 0; i < 48; i++) {
    const x = (thin + thick) / 2;
    if ((SIDE - 2 * x) ** 2 * (thickness - 2 * x) > left) thin = x;
    else thick = x;
  }
  return thick;
}

/** Silindirde (D − 2x)³ = (1 − f)·D³ */
export const cylinderShell = (diameter: number, fraction: number): number => (diameter / 2) * (1 - Math.cbrt(1 - fraction));

/** Çekme boşluğunun yeri: son sıvı modülü büyük olanda kalır. Pay 1,2'den azsa yer kesin sayılmaz. */
export type Cavity = 'plate' | 'riser' | 'unsure';

/** Oranın sınıra bu kadar yakını sınırda sayılır (kayan nokta artığı: 1,2 yerine 1,1999999999999997). */
const SLACK = 1e-9;

/** @param ratio besleyicinin modülü / parçanın modülü; besleyici yoksa 0 */
export function cavityPlace(ratio: number): Cavity {
  if (ratio < 1 - SLACK) return 'plate';
  return ratio < MARGIN - SLACK ? 'unsure' : 'riser';
}
