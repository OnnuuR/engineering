import { tieUnits } from '@/lib/format';
import { solveContinuity, type ContinuityInput, type ContinuityResult } from '@/lib/physics/continuity';
import { FLUIDS } from '@/lib/physics/fluids';
import type { ChoiceParam, NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/** Giriş ve çıkış kesiti sabittir; öğrenci debiyi ve orta bölümün kesitini değiştirir. */
export const CONTINUITY_A1_CM2 = 20;

/** Çizimdeki her dilimin hacmi [L]: girişte 10 cm boyunda bir dilim. */
export const CONTINUITY_SLICE_L = 0.2;

const CM2_TO_M2 = 1e-4;
const L_TO_M3 = 1e-3;
const L_TO_CM3 = 1000;

export type ContinuityFluid = 'water' | 'air';

function isContinuityFluid(value: unknown): value is ContinuityFluid {
  return value === 'water' || value === 'air';
}

/**
 * Debinin aralığı akışkana bağlıdır. Suda 4 L/s, en dar kesitte 8 m/s verir. Havada üst sınır,
 * orta bölüm en darken Mach sayısını 0,3'ün biraz üstüne (0,35) taşır: uyarı görülebilir, hız
 * yine de sıkıştırılabilirliğin küçük bir düzeltme olduğu bölgede kalır.
 */
const Q_RANGE: Record<ContinuityFluid, NumberRange> = {
  water: { min: 0.5, max: 4, step: 0.1 },
  air: { min: 5, max: 60, step: 1 },
};
const Q_DEFAULT: Record<ContinuityFluid, number> = { water: 2, air: 20 };

const A2_RANGE: NumberRange = { min: 5, max: 40, step: 0.5 };

export interface ContinuityParams {
  fluid: ContinuityFluid;
  /** Girişteki hacimsel debi [L/s] */
  q: number;
  /** Orta bölümün kesit alanı [cm²] */
  a2: number;
}

const DEFAULTS: ContinuityParams = { fluid: 'water', q: Q_DEFAULT.water, a2: CONTINUITY_A1_CM2 };

function clamp(value: number, { min, max }: NumberRange): number {
  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function rangeFor(id: string, fluid: ContinuityFluid): NumberRange {
  if (id === 'q') return Q_RANGE[fluid];
  if (id === 'a2') return A2_RANGE;
  throw new Error(`continuity: "${id}" sayısal bir parametre değil`);
}

/**
 * HESAP yolu için katı çözümleme: eksik parametre varsayılanla tamamlanır, verilen değer olduğu
 * gibi kullanılır (aralığa sıkıştırma yok), yanlış tip hata verir.
 */
export function parseContinuityParams(params: SimParams): ContinuityParams {
  const fail = (id: string, expected: string): never => {
    throw new TypeError(`continuity: "${id}" ${expected} olmalı (gelen: ${JSON.stringify(params[id])})`);
  };
  let fluid = DEFAULTS.fluid;
  if (params.fluid !== undefined) fluid = isContinuityFluid(params.fluid) ? params.fluid : fail('fluid', 'water ya da air');
  const number = (id: 'q' | 'a2', fallback: number): number => {
    const value = params[id];
    if (value === undefined) return fallback;
    return isFiniteNumber(value) ? value : fail(id, 'sonlu bir sayı');
  };
  return { fluid, q: number('q', Q_DEFAULT[fluid]), a2: number('a2', DEFAULTS.a2) };
}

/**
 * ETKİLEŞİM yolu: `patch`i önceki duruma uygular, bozuk değeri önceki değerle onarır ve arayüz
 * aralığına sıkıştırır. Akışkan değişince debi yeni akışkanın varsayılanına döner (su 2 L/s,
 * hava 20 L/s: ölçekler farklı); değişiklik debiyi açıkça veriyorsa o geçerlidir.
 */
function applyPatch(patch: SimParams, previous?: SimParams): ContinuityParams {
  const base: ContinuityParams = previous ? applyPatch(previous) : DEFAULTS;
  const fluid = isContinuityFluid(patch.fluid) ? patch.fluid : base.fluid;
  const q = isFiniteNumber(patch.q) ? patch.q : fluid !== base.fluid ? Q_DEFAULT[fluid] : base.q;
  const a2 = isFiniteNumber(patch.a2) ? patch.a2 : base.a2;
  return { fluid, q: clamp(q, rangeFor('q', fluid)), a2: clamp(a2, A2_RANGE) };
}

export function toContinuityInput(p: ContinuityParams): ContinuityInput {
  return {
    fluid: FLUIDS[p.fluid],
    flowRate: p.q * L_TO_M3,
    a1: CONTINUITY_A1_CM2 * CM2_TO_M2,
    a2: p.a2 * CM2_TO_M2,
  };
}

function toQuantities(p: ContinuityParams, r: ContinuityResult): SimQuantities {
  // Debiler L/s'dir: her kesitin kendi alanı ile kendi hızının çarpımı, m³/s'den çevrilir.
  const litres = (m3PerSecond: number) => m3PerSecond / L_TO_M3;
  const sliceCm = (areaCm2: number) => (CONTINUITY_SLICE_L * L_TO_CM3) / areaCm2;
  return {
    q: p.q,
    qSI: p.q * L_TO_M3,
    a1: CONTINUITY_A1_CM2,
    a1SI: CONTINUITY_A1_CM2 * CM2_TO_M2,
    a2SI: p.a2 * CM2_TO_M2,
    a2: p.a2,
    a3: CONTINUITY_A1_CM2,
    v1: r.v1,
    v2: r.v2,
    v3: r.v3,
    q1: litres(r.q1),
    q2: litres(r.q2),
    q3: litres(r.q3),
    areaRatio: r.areaRatio,
    velRatio: r.velRatio,
    rho: FLUIDS[p.fluid].density,
    mdot: r.massFlow,
    mach2: r.mach2,
    slice1: sliceCm(CONTINUITY_A1_CM2),
    slice2: sliceCm(p.a2),
    compressibilityWarning: r.compressibilityWarning,
  };
}

/** Hava gelişmiş seçenektir; tek işi Mach sayısı yükselince süreklilik denkleminin sınırını göstermektir. */
const FLUID_PARAM: ChoiceParam = {
  id: 'fluid',
  kind: 'choice',
  label: 'Akışkan',
  symbol: 'ρ',
  options: [
    { value: 'water', label: 'Su' },
    { value: 'air', label: 'Hava' },
  ],
  hint: tieUnits(
    "Havada debi girişteki hacimsel debidir. Orta bölümde Mach sayısı 0,3'ü aşınca havanın yoğunluğu belirgin biçimde değişir.",
  ),
};

export const continuitySim: SimDefinition = {
  key: 'continuity',
  params: [
    {
      id: 'q',
      kind: 'number',
      label: 'Debi',
      symbol: 'Q',
      unit: 'L/s',
      digits: 1,
      hint: tieUnits('Girişten her saniye geçen hacim. Hava seçilince aralık 5 ile 60 L/s arasındadır.'),
    },
    { id: 'a2', kind: 'number', label: 'Orta bölümün kesit alanı', symbol: 'A₂', unit: 'cm²', digits: 1 },
    FLUID_PARAM,
  ],
  // Debiler iki ondalıklıdır: üç kesitte de "2,00 L/s" okunur. Tablodaki yuvarlanmış A ile v'yi elle
  // çarpan öğrenci son basamakta farklı bir sayı bulabilir (40 cm² × 0,13 m/s = 0,52 L/s, tablo 0,50 L/s).
  quantities: {
    q: { kind: 'number', label: 'Debi (girişteki hacimsel debi)', symbol: 'Q', unit: 'L/s', digits: 2 },
    // SI karşılıkları çözümlü örnek içindir: oradaki her satır m³/s'yi m²'ye böler, birim karıştırmaz.
    qSI: { kind: 'number', label: 'Debi (SI)', symbol: 'Q', unit: 'm³/s', digits: 5, trimZeros: true },
    a1: { kind: 'number', label: 'Giriş kesit alanı', symbol: 'A₁', unit: 'cm²', digits: 1 },
    a1SI: { kind: 'number', label: 'Giriş kesit alanı (SI)', symbol: 'A₁', unit: 'm²', digits: 5, trimZeros: true },
    a2SI: { kind: 'number', label: 'Orta bölümün kesit alanı (SI)', symbol: 'A₂', unit: 'm²', digits: 5, trimZeros: true },
    a2: { kind: 'number', label: 'Orta bölümün kesit alanı', symbol: 'A₂', unit: 'cm²', digits: 1 },
    a3: { kind: 'number', label: 'Çıkış kesit alanı', symbol: 'A₃', unit: 'cm²', digits: 1 },
    v1: { kind: 'number', label: 'Girişte ortalama hız', symbol: 'v₁', unit: 'm/s', digits: 2 },
    v2: { kind: 'number', label: 'Orta bölümde ortalama hız', symbol: 'v₂', unit: 'm/s', digits: 2 },
    v3: { kind: 'number', label: 'Çıkışta ortalama hız', symbol: 'v₃', unit: 'm/s', digits: 2 },
    q1: { kind: 'number', label: 'Girişte debi (A₁·v₁)', symbol: 'Q₁', unit: 'L/s', digits: 2 },
    q2: { kind: 'number', label: 'Orta bölümde debi (A₂·v₂)', symbol: 'Q₂', unit: 'L/s', digits: 2 },
    q3: { kind: 'number', label: 'Çıkışta debi (A₃·v₃)', symbol: 'Q₃', unit: 'L/s', digits: 2 },
    areaRatio: { kind: 'number', label: 'Alan oranı', symbol: 'A₁/A₂', digits: 2 },
    velRatio: { kind: 'number', label: 'Hız oranı', symbol: 'v₂/v₁', digits: 2 },
    rho: { kind: 'number', label: 'Yoğunluk', symbol: 'ρ', unit: 'kg/m³', digits: 1, trimZeros: true },
    mdot: { kind: 'number', label: 'Kütlesel debi', symbol: 'ṁ', unit: 'kg/s', digits: 3, trimZeros: true },
    mach2: { kind: 'number', label: 'Orta bölümde Mach sayısı', symbol: 'Ma₂', digits: 2 },
    slice1: { kind: 'number', label: 'Girişte bir dilimin boyu', symbol: 'ΔV/A₁', unit: 'cm', digits: 1 },
    slice2: { kind: 'number', label: 'Orta bölümde bir dilimin boyu', symbol: 'ΔV/A₂', unit: 'cm', digits: 1 },
    compressibilityWarning: { kind: 'flag', label: 'Sıkıştırılabilirlik uyarısı', symbol: 'Ma₂ > 0,3' },
  },
  // Formülde renkli terim yoktur: basınç bu sayfanın konusu değildir.
  highlights: [],
  // Ma > 0,3 iken orta bölümdeki hız ve hacimsel debi imkânsız değil ama yaklaşıktır.
  validity: {
    invalidWhen: [],
    doubtfulWhen: ['compressibilityWarning'],
    affected: ['v2', 'q2'],
    note: 'Bu ayarlarda orta bölümde havanın yoğunluğu sabit sayılamaz: v₂ ve oradaki hacimsel debi yaklaşık değerdir. Kütlesel debi her kesitte yine aynıdır.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id, params) {
    return rangeFor(id, isContinuityFluid(params.fluid) ? params.fluid : DEFAULTS.fluid);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params) {
    const typed = parseContinuityParams(params);
    return toQuantities(typed, solveContinuity(toContinuityInput(typed)));
  },
};
