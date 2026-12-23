import { MATERIALS, type MaterialId } from './tensile';

/**
 * Sac bükmede geri yaylanma: dar şerit, saf eğilme, akınca gerilmesi artmayan (elastik-ideal plastik) metal. Saf işlevler.
 * Birimler: boy mm, gerilme MPa, E GPa, açı derece. Yarıçap kalınlığın ortasından ölçülür. Bükme açısı, kolun düz durumdan
 * döndüğü açıdır; kolların arasındaki iç açı 180° eksi odur.
 */
export type SheetId = MaterialId;
/** Üç sac, akma dayanımı bölü elastisite modülü büyüyen sırayla; malzemeler çekme deneyininkilerdir (`tensile.ts`). */
export const SHEETS: readonly SheetId[] = ['steel', 'strong', 'aluminium'];
/** Sacların ortak kalınlığı [mm] */
export const THICKNESS = 2;

export interface Bend {
  /** Bükme açısı [°] */
  angle: number;
  /** Orta çizginin yarıçapı [mm] */
  radius: number;
}

/** Akmanın başladığı birim uzama, σ_akma/E: akan lif de yük kalkınca yaklaşık bu kadar geri döner. */
export const elasticShare = (sheet: SheetId): number => MATERIALS[sheet].yield / (1000 * MATERIALS[sheet].e);

/** x = (σ_akma/E)·(R_k/t). Akmayan orta tabaka kalınlığın 2x'idir. */
export const bendNumber = (share: number, radius: number, thickness = THICKNESS): number => (share * radius) / thickness;

/** Yük kalkınca geriye kalan bölüm, θ_s/θ_k = R_k/R_s. x = 0,5 ve üstünde hiçbir lif akmaz: sac düze döner. */
export const keptShare = (x: number): number => (x >= 0.5 ? 0 : 1 - 3 * x + 4 * x ** 3);

/**
 * Yükün `released` payı (0-1) bırakılınca sacın açısı ve yarıçapı. Yük kalkarken sac elastiktir: eğrilik, dolayısıyla açı
 * bırakılan payla doğrusal azalır. Orta çizginin boyu değişmez: yarıçap ile açının çarpımı sabittir.
 */
export function unload(die: Bend, kept: number, released: number): Bend {
  const angle = die.angle * (1 - released * (1 - kept));
  return { angle, radius: (die.radius * die.angle) / angle };
}

/** Yükün tamamı kalkınca `target` açısını veren kalıp açısı [°] */
export const dieFor = (target: number, kept: number): number => target / kept;
