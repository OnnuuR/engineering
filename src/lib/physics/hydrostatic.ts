import { G, P_ATM } from './constants';
import { FLUIDS } from './fluids';

/**
 * Atmosfere açık, durgun sıvının basıncı ve basamaklı bir depodaki düşey kuvvet dengesi.
 * DOM'dan bağımsızdır; simülasyon, çözümlü örnek ve quiz aynı fonksiyonları kullanır.
 *
 * Basınçlar, adında "Absolute" geçmedikçe gösterge basıncıdır; mutlak basınç = gösterge + atmosfer.
 */
export type LiquidId = 'water' | 'gasoline';

export interface Liquid {
  readonly id: LiquidId;
  /** Yoğunluk [kg/m³] */
  readonly density: number;
}

/** Basınç yükünün yazıldığı iki sütunun yoğunlukları [kg/m³]: su ve cıva. */
export const WATER_DENSITY = FLUIDS.water.density;
export const MERCURY_DENSITY = 13_600;

/**
 * Öğretim amaçlı yuvarlatılmış değerler. Tablo `fluids.ts` içindekinden ayrıdır: oradaki
 * kimlikler Venturi'nin akışkan seçimini tipler ve buraya eklenen bir sıvı orada da geçerli bir
 * seçenek olurdu. Su iki tabloda aynı sayıdır.
 */
export const LIQUIDS: Readonly<Record<LiquidId, Liquid>> = {
  water: { id: 'water', density: WATER_DENSITY },
  gasoline: { id: 'gasoline', density: 750 },
};

export function isLiquidId(value: unknown): value is LiquidId {
  return typeof value === 'string' && Object.hasOwn(LIQUIDS, value);
}

function assertPositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} sonlu ve pozitif bir sayı olmalı (gelen: ${value})`);
  }
}

function assertNotNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} sonlu olmalı ve negatif olamaz (gelen: ${value})`);
  }
}

/** Serbest yüzeyden `depth` kadar aşağıdaki gösterge basıncı ρgh [Pa]. */
export function gaugeAtDepth(density: number, depth: number, gravity: number = G): number {
  assertPositive('density', density);
  assertNotNegative('depth', depth);
  assertPositive('gravity', gravity);
  return density * gravity * depth;
}

/** Aynı gösterge basıncının oluştuğu derinlik [m] (ρgh'nin tersi; basınç yükü). */
export function depthForGauge(gauge: number, density: number, gravity: number = G): number {
  assertNotNegative('gauge', gauge);
  assertPositive('density', density);
  assertPositive('gravity', gravity);
  return gauge / (density * gravity);
}

/**
 * Basamaklı depo: taban alanı A₁ ve yüksekliği h₁ olan gövdenin üstünde, kesit alanı A₂ olan bir
 * üst bölüm. A₂ < A₁ ise gövdenin yatay bir tavanı, A₂ > A₁ ise üst bölümün yatay bir basamağı
 * vardır. Çeperler ya düşey ya yataydır: sıvıya düşey kuvvet uygulayan tek çeper o yatay
 * parçadır ve kuvveti tek çarpımdır.
 */
export interface SteppedVesselInput {
  /** Sıvı yoğunluğu [kg/m³], > 0 */
  density: number;
  /** Sıvı yüksekliği h [m], tabandan serbest yüzeye, > 0 */
  level: number;
  /** Taban alanı A₁ [m²], > 0 */
  baseArea: number;
  /** Gövde yüksekliği h₁ [m], > 0 */
  bodyHeight: number;
  /** Üst bölümün kesit alanı A₂ [m²], > 0 */
  upperArea: number;
  /** Yerçekimi ivmesi [m/s²], > 0. Varsayılan G. */
  gravity?: number;
  /** Serbest yüzeydeki mutlak basınç [Pa], > 0. Varsayılan P_ATM. */
  atmosphere?: number;
}

export interface SteppedVesselResult {
  /** Özgül ağırlık ρg [N/m³] */
  specificWeight: number;
  /** Üst bölümdeki sıvı yüksekliği max(0, h − h₁) [m] */
  upperLevel: number;
  /** Tabandaki gösterge basıncı [Pa] */
  bottomGauge: number;
  /** Tabandaki mutlak basınç [Pa] */
  bottomAbsolute: number;
  /** Gövde tavanı hizasındaki gösterge basıncı [Pa]; sıvı oraya ulaşmadıysa 0 */
  stepGauge: number;
  /** Gövde tavanı hizasındaki mutlak basınç [Pa] */
  stepAbsolute: number;
  /** Tabandaki mutlak basınç / atmosfer basıncı */
  absoluteRatio: number;
  /** Sıvı hacmi [m³] */
  volume: number;
  /** Tabanın üstündeki düşey sütunun hacmi A₁·h [m³]; F = W olan hacim */
  columnVolume: number;
  /** Sıvının kütlesi [kg] */
  mass: number;
  /** Sıvının ağırlığı ρgV [N] */
  weight: number;
  /** Sıvının tabana uyguladığı net kuvvet: gösterge basıncı × A₁ [N] */
  bottomForce: number;
  /**
   * F − W [N], çeper tarafından hesaplanır: gövde tavanı hizasındaki gösterge basıncı × (A₁ − A₂).
   * > 0 ise tavan sıvıyı aşağı bastırır, < 0 ise basamak sıvıyı taşır.
   */
  wallForce: number;
  /** F / W */
  forceRatio: number;
  /** Tabandaki gösterge basıncının su sütunu karşılığı [m] */
  waterHead: number;
  /** Tabandaki gösterge basıncının cıva sütunu karşılığı [m] */
  mercuryHead: number;
}

export function solveSteppedVessel(input: SteppedVesselInput): SteppedVesselResult {
  const { density, level, baseArea, bodyHeight, upperArea } = input;
  const gravity = input.gravity ?? G;
  const atmosphere = input.atmosphere ?? P_ATM;

  assertPositive('level', level);
  assertPositive('baseArea', baseArea);
  assertPositive('bodyHeight', bodyHeight);
  assertPositive('upperArea', upperArea);
  assertPositive('atmosphere', atmosphere);

  const upperLevel = Math.max(0, level - bodyHeight);
  const bottomGauge = gaugeAtDepth(density, level, gravity);
  const stepGauge = gaugeAtDepth(density, upperLevel, gravity);

  // Taban yalnızca üstündeki sıvı yüksekliğini görür; ağırlık ise kabın bütün hacmini.
  const volume = baseArea * Math.min(level, bodyHeight) + upperArea * upperLevel;
  const mass = density * volume;
  const weight = mass * gravity;
  const bottomForce = bottomGauge * baseArea;

  // Aradaki fark F − W çıkarmasından değil, sıvıya düşey kuvvet uygulayan tek çeperden hesaplanır:
  // paradoksun çözümü budur, dik çeperli kapta da yuvarlama artığı değil tam sıfır çıkar.
  // Sıvı gövde tavanına ulaşmadıysa ıslak yatay çeper yoktur (0 × negatif alan −0 verirdi).
  const wallForce = upperLevel > 0 ? stepGauge * (baseArea - upperArea) : 0;

  const bottomAbsolute = atmosphere + bottomGauge;

  return {
    specificWeight: density * gravity,
    upperLevel,
    bottomGauge,
    bottomAbsolute,
    stepGauge,
    stepAbsolute: atmosphere + stepGauge,
    absoluteRatio: bottomAbsolute / atmosphere,
    volume,
    columnVolume: baseArea * level,
    mass,
    weight,
    bottomForce,
    wallForce,
    forceRatio: bottomForce / weight,
    waterHead: depthForGauge(bottomGauge, WATER_DENSITY, gravity),
    mercuryHead: depthForGauge(bottomGauge, MERCURY_DENSITY, gravity),
  };
}

/** Tabandan `z` yüksekliğindeki gösterge basıncı [Pa]; serbest yüzeyde ve üstünde 0 (çizim için). */
export function gaugeAtHeight(z: number, input: Pick<SteppedVesselInput, 'density' | 'level' | 'gravity'>): number {
  if (!Number.isFinite(z)) throw new RangeError(`z sonlu bir sayı olmalı (gelen: ${z})`);
  assertPositive('level', input.level);
  return gaugeAtDepth(input.density, Math.max(0, input.level - z), input.gravity);
}
