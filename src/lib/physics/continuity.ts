import type { Fluid } from './fluids';
import { MACH_LIMIT } from './venturi';

/**
 * Kesiti değişen, kolu olmayan dolu bir borudaki kararlı akışın süreklilik modeli. DOM'dan
 * bağımsızdır; simülasyon, çözümlü örnek ve quiz aynı fonksiyonu kullanır. Basınç yoktur:
 * debi verilir, her kesitteki ortalama hız debiden ve kesitten çıkar (v = Q/A).
 *
 * İstasyonlar: 1 = giriş, 2 = orta bölüm, 3 = çıkış (A3 = A1). Yoğunluk sabit sayılır; gazda bu
 * ancak Mach sayısı küçükken doğrudur, o yüzden orta bölümün Mach sayısı da hesaplanır. Gazda
 * verilen debi girişteki hacimsel debidir.
 */
export interface ContinuityInput {
  fluid: Fluid;
  /** Girişteki hacimsel debi [m³/s], >= 0 */
  flowRate: number;
  /** Giriş (ve çıkış) kesit alanı [m²], > 0 */
  a1: number;
  /** Orta bölümün kesit alanı [m²], > 0 */
  a2: number;
}

export interface ContinuityResult {
  /** Kesitlerdeki ortalama hız [m/s] */
  v1: number;
  v2: number;
  v3: number;
  /** Her kesitte kendi alanı ile kendi hızının çarpımı [m³/s] (kopyalanmaz, yeniden çarpılır) */
  q1: number;
  q2: number;
  q3: number;
  /** A1 / A2 */
  areaRatio: number;
  /** v2 / v1 (v1 = 0 iken de tanımlı: süreklilikten A1/A2) */
  velRatio: number;
  /** Kütlesel debi ρQ [kg/s] */
  massFlow: number;
  /** Orta bölümde Mach sayısı v2/c */
  mach2: number;
  /** Gaz ve Ma₂ > 0,3: hacimsel debi artık her kesitte aynı sayılamaz */
  compressibilityWarning: boolean;
}

export function solveContinuity({ fluid, flowRate, a1, a2 }: ContinuityInput): ContinuityResult {
  if (!(a1 > 0) || !(a2 > 0)) throw new RangeError('süreklilik: kesit alanları pozitif olmalı');
  if (!(flowRate >= 0)) throw new RangeError('süreklilik: debi negatif olamaz');

  const v1 = flowRate / a1;
  const v2 = flowRate / a2;
  const v3 = flowRate / a1;
  const mach2 = v2 / fluid.soundSpeed;
  return {
    v1,
    v2,
    v3,
    q1: a1 * v1,
    q2: a2 * v2,
    q3: a1 * v3,
    areaRatio: a1 / a2,
    velRatio: a1 / a2,
    massFlow: fluid.density * flowRate,
    mach2,
    compressibilityWarning: fluid.isGas && mach2 > MACH_LIMIT,
  };
}

// ---------------------------------------------------------------------------
// Boru boyunca profil (çizim için). x boyutsuzdur: 0 = giriş, 1 = çıkış. Orta bölüm uzundur ki
// dört kat uzayan bir dilim de içine sığsın.
// ---------------------------------------------------------------------------

export const CONTINUITY_PROFILE = {
  convergeStart: 0.22,
  middleStart: 0.32,
  middleEnd: 0.68,
  divergeEnd: 0.78,
  /** İstasyon konumları */
  station1: 0.11,
  station2: 0.5,
  station3: 0.89,
} as const;

function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** 0 = giriş kesiti, 1 = orta bölüm kesiti. Geçişler yumuşaktır. */
export function middleBlend(x: number): number {
  const p = CONTINUITY_PROFILE;
  if (x <= p.convergeStart || x >= p.divergeEnd) return 0;
  if (x < p.middleStart) return smoothstep((x - p.convergeStart) / (p.middleStart - p.convergeStart));
  if (x <= p.middleEnd) return 1;
  return 1 - smoothstep((x - p.middleEnd) / (p.divergeEnd - p.middleEnd));
}

/**
 * Yerel kesit alanı (birimi `a1` ile `a2`nin birimidir). Alan doğrusal karışır: çizimde borunun
 * yüksekliği alanla orantılı olduğu için duvar da aynı eğriyi çizer.
 */
export function areaAt(x: number, a1: number, a2: number): number {
  return a1 + (a2 - a1) * middleBlend(x);
}
