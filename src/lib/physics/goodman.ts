/**
 * Goodman ölçütü: gerilmesi bir ortalamanın çevresinde sabit genlikle gidip gelen çelik parçanın yorulmaya ve akmaya
 * karşı emniyeti. Saf işlevler; bütün gerilmeler MPa.
 *
 * Yorulma: 1/S_yorulma = σ_a/σ_D + σ_m/σ_ç. Akma: S_akma = σ_akma/(σ_m + σ_a). İki emniyet de yükün bütününün, yani
 * ortalama ile genliğin birlikte kaç kat büyüyebileceğidir. σ_D düzeltilmiş dayanma sınırıdır: yüzey, çentik ve boyut içindedir.
 * Ölçüt çekme yönündeki ortalama içindir (σ_m ≥ 0).
 */
interface Steel {
  /** Çekme dayanımı σ_ç */
  ultimate: number;
  /** Akma dayanımı σ_akma */
  yield: number;
}

/** Sayfadaki çelik: temsilî değerler. */
export const STEEL: Steel = { ultimate: 600, yield: 400 };

/** Değişken gerilme: ortalama σ_m ve genlik σ_a */
export interface Cycle {
  mean: number;
  amplitude: number;
}

/** İki uç arasında gidip gelen gerilmenin ortalaması ve genliği */
export function splitCycle(highest: number, lowest: number): Cycle {
  if (!(highest >= lowest)) throw new RangeError(`goodman: en büyük gerilme en küçüğünden küçük olamaz (gelen: ${highest}, ${lowest})`);
  return { mean: (highest + lowest) / 2, amplitude: (highest - lowest) / 2 };
}

/** Goodman doğrusunun `mean` ortalamadaki yüksekliği: sonsuz ömür için izin verilen genlik */
export const ceilingAt = (mean: number, endurance: number, { ultimate }: Steel = STEEL): number => endurance * (1 - mean / ultimate);

/** Yorulma emniyeti: başlangıçtan geçen ışın üstünde Goodman doğrusuna uzaklık, işletme noktasına uzaklık cinsinden */
export function fatigueSafety({ mean, amplitude }: Cycle, endurance: number, { ultimate }: Steel = STEEL): number {
  if (!(mean >= 0)) throw new RangeError(`goodman: ortalama gerilme eksi olamaz (gelen: ${mean})`);
  if (!(amplitude > 0 && endurance > 0)) throw new RangeError(`goodman: genlik ve dayanma sınırı artı olmalı (gelen: ${amplitude}, ${endurance})`);
  return 1 / (amplitude / endurance + mean / ultimate);
}

/** Akma emniyeti: ilk çevrimin tepesi akma dayanımının neresinde? */
export const yieldSafety = ({ mean, amplitude }: Cycle, { yield: limit }: Steel = STEEL): number => limit / (mean + amplitude);

/** Emniyet yeterli mi? Hüküm, yazılan iki basamağa bakar: tabloda "1,00" duran parçaya "yorulur" denmez. */
export const holds = (safety: number): boolean => Math.round(safety * 100) >= 100;

/** Goodman doğrusu ile akma doğrusunun (σ_m + σ_a = σ_akma) kesiştiği nokta */
export function corner(endurance: number, { ultimate, yield: limit }: Steel = STEEL): Cycle {
  const mean = (limit - endurance) / (1 - endurance / ultimate);
  return { mean, amplitude: limit - mean };
}
