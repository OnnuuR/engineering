import { G, P_ATM } from './constants';
import { FLUIDS } from './fluids';

/**
 * Büyük, üstü açık bir depodan iki çıkış: çeperdeki küçük bir delik (Torricelli) ve dolu akan bir
 * sifon hortumu. Yarı-kararlı model: serbest yüzey sabit tutulur (depo büyük), sürtünme yok, hortumun
 * kesiti her yerde aynı. Yükseklikler serbest yüzeyden ölçülür. DOM'dan bağımsızdır.
 *
 * Bernoulli, yüzeyden çıkışa: p_atm + 0 + 0 = p_atm + ½ρV² − ρg·h  ⇒  V = √(2gh). h, yüzeyle ÇIKIŞ
 * arasındaki düşüdür; tepe denkleme girmez. Yüzeyden tepeye: p_tepe = p_atm − ρg·H − ½ρV²
 * = p_atm − ρg(H + h): tepedeki basınç, tepe ile çıkış arasındaki su sütunu kadar atmosferin altındadır.
 *
 * Dört bölge:
 * - akış yok (h ≤ 0): iki hız 0; hortum dolu değil, tepe basıncı tanımsız (NaN);
 * - geçersiz (formül tepe basıncını buhar basıncının altına indiriyor): delik akar; sifonun hızı ve
 *   tepe basıncı bu modelle hesaplanmaz (NaN). İdeal fizikte akış tepede bir buhar cebiyle, daha
 *   yavaş sürer; gerçekte çözünmüş hava sifonu çoğunlukla koparır. Model ikisini de hesaplamaz;
 * - sınıra yakın (buhar basıncına ρg·1 m'den az pay): sayılar aynı, sonuç şüpheli;
 * - akıyor: geri kalan her durum.
 */
export interface SiphonInput {
  /** Çıkışın (ve deliğin) serbest yüzeyin altındaki derinliği h [m]; negatif: yüzeyin üstünde */
  drop: number;
  /** Sifon tepesinin serbest yüzeyin üstündeki yüksekliği H [m], >= 0 */
  crest: number;
  /** Yoğunluk [kg/m³]; verilmezse su */
  density?: number;
  /** Buhar basıncı [Pa, mutlak]; verilmezse suyunki */
  vaporPressure?: number;
  /** Serbest yüzeydeki ve çıkıştaki basınç [Pa, mutlak] */
  atmosphere?: number;
  gravity?: number;
}

export type SiphonRegion = 'noFlow' | 'invalid' | 'nearLimit' | 'flowing';

export interface SiphonResult {
  region: SiphonRegion;
  /** Çıkış yüzeyin altında mı (h > 0)? Değilse ne delikten ne sifondan akış olur. */
  flowing: boolean;
  /** Formül tepe basıncını buhar basıncının altına indiriyor: model sifon için geçersiz. */
  vaporAtCrest: boolean;
  /** Sifon akıyor ve model geçerli (sınıra yakın durum dahil). */
  running: boolean;
  /** Buhar basıncına ρg·1 m'den az pay kaldı (yalnızca `running` iken). */
  nearLimit: boolean;
  /** Delikten çıkan jetin hızı [m/s]; h <= 0 ise 0 */
  vHole: number;
  /** Sifonun çıkışındaki hız [m/s]; akış yoksa 0, geçersiz bölgede NaN */
  vSiphon: number;
  /** Tepedeki mutlak basınç [Pa]; akış yoksa ya da geçersiz bölgede NaN */
  pCrestAbs: number;
  /** Tepe ile çıkış arasındaki düşey uzaklık H + h [m] */
  crestAboveOutlet: number;
  /** Tepe basıncının buhar basıncına indiği yükseklik [m, yüzeyden]: (p_atm − p_v)/(ρg) − h */
  ceiling: number;
}

const SIPHON_WATER = FLUIDS.water;
/** Sınıra yakınlık payı: buhar basıncının üstünde ρg × bu yükseklikten az kaldıysa [m]. */
export const NEAR_LIMIT_M = 1;

/** (p_atm − p_v)/(ρg): tepe ile çıkış arasındaki en büyük uzaklık [m] */
export function limitHeight(
  density = SIPHON_WATER.density,
  vaporPressure = SIPHON_WATER.vaporPressure ?? 0,
  atmosphere = P_ATM,
  gravity = G,
): number {
  return (atmosphere - vaporPressure) / (density * gravity);
}

/** V = √(2gh): h kadar serbest düşen bir taşın hızı. Çıkış yüzeyin altında değilse 0. */
export function torricelliSpeed(drop: number, gravity = G): number {
  if (!Number.isFinite(drop)) throw new RangeError('torricelli: düşü sonlu olmalı');
  return drop > 0 ? Math.sqrt(2 * gravity * drop) : 0;
}

/**
 * Yatay çıkan jetin, deliğin y altındaki zemine düştüğü yatay uzaklık: x = V·t, y = ½gt²
 * ⇒ x = 2√(h·y). Delik yüzeyin h altında. Sahne menzil çizmez; bu işlev "Derinleş"teki türetimin
 * (x = 2√(h·y), en uzak delik h = y'de) kaynağıdır ve birim testi o iddiaları bununla sınar.
 */
export function jetRange(drop: number, heightAboveFloor: number): number {
  if (!Number.isFinite(drop) || !Number.isFinite(heightAboveFloor) || heightAboveFloor < 0) {
    throw new RangeError('menzil: düşü sonlu, yükseklik negatif olmayan bir sayı olmalı');
  }
  return drop > 0 ? 2 * Math.sqrt(drop * heightAboveFloor) : 0;
}

export function solveSiphon(input: SiphonInput): SiphonResult {
  const { drop, crest } = input;
  const density = input.density ?? SIPHON_WATER.density;
  const pv = input.vaporPressure ?? SIPHON_WATER.vaporPressure ?? 0;
  const patm = input.atmosphere ?? P_ATM;
  const g = input.gravity ?? G;
  if (!Number.isFinite(drop)) throw new RangeError('sifon: çıkış derinliği sonlu olmalı');
  if (!Number.isFinite(crest) || crest < 0) {
    throw new RangeError('sifon: tepe yüksekliği sonlu ve negatif olmayan bir sayı olmalı');
  }
  if (!(density > 0) || !(g > 0)) throw new RangeError('sifon: yoğunluk ve yerçekimi pozitif olmalı');

  const flowing = drop > 0;
  const crestAboveOutlet = crest + drop;
  const vHole = torricelliSpeed(drop, g);
  // Hortum dolu akarken tepedeki basınç; akış yoksa ya da geçersizse yalnızca bölge kararına girer.
  const pFormula = patm - density * g * crestAboveOutlet;
  const vaporAtCrest = flowing && pFormula < pv;
  const running = flowing && !vaporAtCrest;
  const nearLimit = running && pFormula - pv < density * g * NEAR_LIMIT_M;
  const region: SiphonRegion = !flowing ? 'noFlow' : vaporAtCrest ? 'invalid' : nearLimit ? 'nearLimit' : 'flowing';
  return {
    region,
    flowing,
    vaporAtCrest,
    running,
    nearLimit,
    vHole,
    vSiphon: running ? vHole : flowing ? Number.NaN : 0,
    pCrestAbs: running ? pFormula : Number.NaN,
    crestAboveOutlet,
    ceiling: limitHeight(density, pv, patm, g) - drop,
  };
}
