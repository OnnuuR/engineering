import { G } from './constants';
import { MERCURY_DENSITY, WATER_DENSITY } from './hydrostatic';

/**
 * U borulu manometre: sol kolun ucunda basıncı ölçülen gaz, sağ kolun ucunda hava vardır. Kolların kesiti ve boyu eştir;
 * sol kol diktir, sağdaki (açık) kol dibinden yatırılabilir. Yükseklikler kolların dibinden ölçülür, basınçların hepsi
 * gösterge basıncıdır. Gazın kendi sütunu ihmal edilir.
 */
export interface ManometerInput {
  /** Tanktaki gazın gösterge basıncı [Pa]; eksi: havanınkinden düşük */
  gauge: number;
  /** Manometre sıvısının yoğunluğu [kg/m³], > 0 */
  density: number;
  /** Açık kolun yatayla açısı [rad], 0 ile π/2 arası */
  tilt: number;
  /** Bir kolun boyu; kollardaki sıvının toplam boyu da bu kadardır [m], > 0 */
  arm: number;
}

/** İki yüzeyin yeri [m] */
export interface Surfaces {
  /** Soldaki ve sağdaki yüzeyin yüksekliği */
  left: number;
  right: number;
  /** Sağdaki yüzeyin kol boyunca yeri */
  along: number;
}

export interface ManometerLevels extends Surfaces {
  /** Sağdaki yüzeyin soldakinden yüksekliği p/(ρg) [m]; tank emişteyse eksi */
  rise: number;
  /** İki yüzeyin düzeyleri arasında açık kol boyunca uzunluk [m]; soldaki yüzey kolun ağzından yukarıdaysa NaN */
  length: number;
  /** Sıvı açık uçtan taşıyor: istenen fark, yatırılmış kolun çıktığı yükseklikten büyük */
  spills: boolean;
}

/** Manometre sıvılarının yoğunlukları [kg/m³]; yağınki öğretim amaçlı yuvarlak bir değerdir. */
export const MANOMETER_DENSITY = { water: WATER_DENSITY, oil: 800, mercury: MERCURY_DENSITY } as const;
export type ManometerLiquid = keyof typeof MANOMETER_DENSITY;

/**
 * Yüzeylerin yeri. Farkı yalnızca basınç ile yoğunluk belirler; kolların kesiti eş ve sıvının miktarı sabit olduğundan
 * bir yüzeyin indiği kadar öbürü kendi kolu boyunca ilerler: left + along = arm.
 */
export function levelsOf({ gauge, density, tilt, arm }: ManometerInput): ManometerLevels {
  if (!Number.isFinite(gauge)) throw new RangeError(`basınç sonlu bir sayı olmalı (gelen: ${gauge})`);
  if (!(density > 0 && arm > 0)) throw new RangeError(`yoğunluk ve kol boyu pozitif olmalı (gelen: ${density}, ${arm})`);
  if (!(tilt > 0 && tilt <= Math.PI / 2)) throw new RangeError(`eğim 0 ile 90 derece arasında olmalı (gelen: ${tilt} rad)`);
  const slope = Math.sin(tilt);
  const rise = gauge / (density * G);
  const along = (arm + rise) / (1 + slope);
  const left = arm - along;
  return {
    rise,
    left,
    right: along * slope,
    along,
    length: left <= arm * slope ? Math.abs(rise) / slope : Number.NaN,
    spills: rise > arm * slope,
  };
}

/**
 * Borunun sıvı dolu bir yerindeki gösterge basıncı [Pa], sol koldan yürüyerek: gazın basıncına, soldaki yüzeyden oraya
 * kadar inilen yükseklik eklenir (çıkılan çıkarılır). `height` kolların dibinden ölçülür, dirsekte eksidir.
 */
export const gaugeInLiquid = ({ gauge, density }: ManometerInput, { left }: ManometerLevels, height: number): number =>
  gauge + density * G * (left - height);

/**
 * Dirsek, iki kola teğet bir çember yayıdır; yarıçapı kolların eksenleri arasındaki uzaklığın yarısıdır. Yayın merkezinin
 * ve en alt noktasının yüksekliği [m]: kol dikken 0 ve −radius, yatırıldıkça ikisi de yükselir.
 */
export function bendOf(tilt: number, radius: number): { centre: number; bottom: number } {
  const centre = radius * Math.tan(Math.PI / 4 - tilt / 2);
  return { centre, bottom: centre - radius };
}
