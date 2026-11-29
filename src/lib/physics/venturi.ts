import { G, P_ATM } from './constants';
import type { Fluid } from './fluids';

/**
 * Yatay (veya hafif eğimli) bir Venturi borusunun tek boyutlu, kararlı,
 * sıkıştırılamaz akış modeli. DOM'dan bağımsızdır; simülasyon, çözümlü örnek
 * ve quiz aynı fonksiyonu kullanır.
 *
 * İstasyonlar: 1 = giriş, 2 = boğaz, 3 = çıkış (A3 = A1).
 * Basınçlar gösterge (gauge) basıncıdır; mutlak basınç = gösterge + P_ATM.
 */
export interface VenturiInput {
  fluid: Fluid;
  /** Giriş hızı [m/s], >= 0 */
  v1: number;
  /** Giriş kesit alanı [m²], > 0 */
  a1: number;
  /** Boğaz kesit alanı [m²], > 0 */
  a2: number;
  /** Girişteki gösterge basıncı [Pa] */
  p1Gauge: number;
  /** Boğazın ve çıkışın girişe göre yüksekliği [m]; yukarı pozitif. Varsayılan 0. */
  dz?: number;
  /**
   * Kalıcı basınç kaybı oranı: ideal giriş-boğaz basınç farkının (½ρ(v2² − v1²)) kesri.
   * 0 = ideal (sürtünmesiz). Klasik Venturi için tipik değer 0,05-0,20.
   */
  lossFraction?: number;
}

export interface VenturiResult {
  /** A1 / A2 */
  areaRatio: number;
  /** d2 / d1 (dairesel kesit) */
  diameterRatio: number;
  /** Hacimsel debi [m³/s] */
  flowRate: number;
  v1: number;
  v2: number;
  v3: number;
  /** Dinamik basınçlar ½ρv² [Pa] */
  dyn1: number;
  dyn2: number;
  dyn3: number;
  /** Statik gösterge basınçları [Pa] */
  p1Gauge: number;
  p2Gauge: number;
  p3Gauge: number;
  /** Boğazdaki mutlak statik basınç [Pa] */
  p2Abs: number;
  /** Yükseklik terimi ρ·g·dz [Pa] (2 ve 3 istasyonları için) */
  elevationPressure: number;
  /** Toplam basınç p + ½ρv² + ρgz [Pa, gösterge tabanlı] */
  total1: number;
  total2: number;
  total3: number;
  /** Kalıcı basınç kaybı [Pa] (boğaz-çıkış arasında) */
  loss: number;
  /** p1 − p2 [Pa] */
  deltaP: number;
  /** deltaP'nin akışkan sütunu karşılığı [m] */
  headDrop: number;
  /** Boğazdaki Mach sayısı (v2 / ses hızı) */
  mach2: number;
  /** Boğaz basıncı atmosfer basıncının altında mı? */
  belowAtmosphere: boolean;
  /** Sıvı için: boğaz mutlak basıncı buhar basıncına indi mi? */
  cavitating: boolean;
  /** Mutlak basınç <= 0: model fiziksel anlamını yitirdi. */
  unphysical: boolean;
  /** Gaz için Ma > 0,3: sıkıştırılamazlık varsayımı bozuldu. */
  compressibilityWarning: boolean;
}

/** Sıkıştırılamazlık varsayımının makul sayıldığı Mach sınırı. */
export const MACH_LIMIT = 0.3;

/**
 * Modelin anlamlı kaldığı en düşük statik basınç [Pa, gösterge]: sıvıda buhar
 * basıncı (altında akışkan kaynar), buhar basıncı tanımlı değilse mutlak sıfır.
 * Boğaz basıncı buraya inince `cavitating` ya da `unphysical` bayrağı kalkar;
 * modelin bunun altında verdiği sayı gerçek bir basınç değildir.
 */
export function pressureFloor(fluid: Fluid): number {
  return (fluid.vaporPressure ?? 0) - P_ATM;
}

function assertFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} sonlu bir sayı olmalı (gelen: ${value})`);
}

export function solveVenturi(input: VenturiInput): VenturiResult {
  const { fluid, v1, a1, a2, p1Gauge } = input;
  const dz = input.dz ?? 0;
  const lossFraction = input.lossFraction ?? 0;

  assertFinite('v1', v1);
  assertFinite('a1', a1);
  assertFinite('a2', a2);
  assertFinite('p1Gauge', p1Gauge);
  assertFinite('dz', dz);
  assertFinite('lossFraction', lossFraction);
  if (v1 < 0) throw new RangeError('v1 negatif olamaz');
  if (a1 <= 0 || a2 <= 0) throw new RangeError('Kesit alanları pozitif olmalı');
  if (lossFraction < 0 || lossFraction > 1) throw new RangeError('lossFraction 0-1 aralığında olmalı');

  const rho = fluid.density;
  const areaRatio = a1 / a2;

  // Süreklilik: A1·v1 = A2·v2 = A3·v3, A3 = A1
  const flowRate = a1 * v1;
  const v2 = v1 * areaRatio;
  const v3 = v1;

  const dyn1 = 0.5 * rho * v1 * v1;
  const dyn2 = 0.5 * rho * v2 * v2;
  const dyn3 = dyn1;

  const elevationPressure = rho * G * dz;

  // Bernoulli (1 -> 2): p1 + ½ρv1² = p2 + ½ρv2² + ρg·dz
  const p2Gauge = p1Gauge + dyn1 - dyn2 - elevationPressure;

  // Kalıcı kayıp difüzörde (2 -> 3) oluşur.
  const loss = lossFraction * (dyn2 - dyn1);
  const p3Gauge = p1Gauge - elevationPressure - loss;

  const total1 = p1Gauge + dyn1;
  const total2 = p2Gauge + dyn2 + elevationPressure;
  const total3 = p3Gauge + dyn3 + elevationPressure;

  const p2Abs = p2Gauge + P_ATM;
  const deltaP = p1Gauge - p2Gauge;
  const mach2 = v2 / fluid.soundSpeed;

  return {
    areaRatio,
    diameterRatio: Math.sqrt(a2 / a1),
    flowRate,
    v1,
    v2,
    v3,
    dyn1,
    dyn2,
    dyn3,
    p1Gauge,
    p2Gauge,
    p3Gauge,
    p2Abs,
    elevationPressure,
    total1,
    total2,
    total3,
    loss,
    deltaP,
    headDrop: deltaP / (rho * G),
    mach2,
    belowAtmosphere: p2Gauge < 0,
    cavitating: fluid.vaporPressure !== null && p2Abs <= fluid.vaporPressure,
    unphysical: p2Abs <= 0,
    compressibilityWarning: fluid.isGas && mach2 > MACH_LIMIT,
  };
}

// ---------------------------------------------------------------------------
// Boru boyunca profil (çizim ve yerel değerler için). x boyutsuzdur: 0 = giriş, 1 = çıkış.
// ---------------------------------------------------------------------------

export const PROFILE = {
  convergeStart: 0.24,
  throatStart: 0.42,
  throatEnd: 0.58,
  divergeEnd: 0.8,
  /** İstasyon konumları */
  station1: 0.12,
  station2: 0.5,
  station3: 0.9,
} as const;

function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** 0 = giriş çapı, 1 = boğaz çapı. Daralma ve genişleme yumuşak geçişlidir. */
export function throatBlend(x: number): number {
  if (x <= PROFILE.convergeStart || x >= PROFILE.divergeEnd) return 0;
  if (x < PROFILE.throatStart) {
    return smoothstep((x - PROFILE.convergeStart) / (PROFILE.throatStart - PROFILE.convergeStart));
  }
  if (x <= PROFILE.throatEnd) return 1;
  return 1 - smoothstep((x - PROFILE.throatEnd) / (PROFILE.divergeEnd - PROFILE.throatEnd));
}

/** Yerel kesit alanı [m²]. Çap doğrusal karışır (dairesel kesit), alan çapın karesiyle değişir. */
export function areaAt(x: number, a1: number, a2: number): number {
  const d1 = Math.sqrt(a1);
  const d2 = Math.sqrt(a2);
  const d = d1 + (d2 - d1) * throatBlend(x);
  return d * d;
}

/** Yerel ortalama hız [m/s] (süreklilik). */
export function velocityAt(x: number, input: Pick<VenturiInput, 'v1' | 'a1' | 'a2'>): number {
  return (input.v1 * input.a1) / areaAt(x, input.a1, input.a2);
}

/** Kaybın x konumuna kadar birikmiş kesri (0-1): difüzör boyunca doğrusal. */
function lossProgress(x: number): number {
  const t = (x - PROFILE.throatEnd) / (PROFILE.divergeEnd - PROFILE.throatEnd);
  return Math.min(1, Math.max(0, t));
}

/** Yüksekliğin x konumuna kadar kazanılmış kesri (0-1): daralma boyunca yumuşak. */
function elevationProgress(x: number): number {
  return smoothstep((x - PROFILE.convergeStart) / (PROFILE.throatStart - PROFILE.convergeStart));
}

/** Yerel statik gösterge basıncı [Pa]. */
export function staticPressureAt(x: number, input: VenturiInput, result: VenturiResult): number {
  const u = velocityAt(x, input);
  const dyn = 0.5 * input.fluid.density * u * u;
  return (
    result.total1 - dyn - result.elevationPressure * elevationProgress(x) - result.loss * lossProgress(x)
  );
}

/** Yerel toplam basınç [Pa]: ideal akışta sabit, kayıp varsa difüzörde düşer. */
export function totalPressureAt(x: number, result: VenturiResult): number {
  return result.total1 - result.loss * lossProgress(x);
}
