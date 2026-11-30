import { tieUnits } from '@/lib/format';
import { G } from '@/lib/physics/constants';
import {
  LIQUIDS,
  isLiquidId,
  solveSteppedVessel,
  type LiquidId,
  type SteppedVesselInput,
  type SteppedVesselResult,
} from '@/lib/physics/hydrostatic';
import type { ChoiceParam, NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/** Gövde sabittir: öğrenci yalnızca üst bölümün kesitini ve sıvı yüksekliğini değiştirir. */
export const HYDRO_BASE_AREA_M2 = 2;
export const HYDRO_BODY_HEIGHT_M = 1;

/** Kâğıt düzlemine dik kalınlık [m]. 1 m olduğu için çizilen genişlik [m] kesit alanına [m²] eşittir. */
export const HYDRO_THICKNESS_M = 1;

/** Çizilen deponun ağzı [m]: en yüksek sıvı yüksekliğinde bile serbest yüzeyin üstünde çeper kalır. */
export const HYDRO_RIM_M = 12.4;

/**
 * Tahmin kapısı kilitliyken çizimde kesikli görünen borunun kesit alanı [m²]. Kapının sorusu bu
 * boruyu anlatır; sayfadaki gösteri de aynı değerde biter.
 */
export const HYDRO_PREVIEW_UPPER_AREA = 0.2;

// Büyüklükler metnin kullandığı birimlerle verilir. Bölme bilerek seçildi: 117 720 / 1000 tam
// 117,72'ye en yakın sayıdır, 1e-3 ile çarpım son bitte ondan ayrılabilir.
const PA_PER_KPA = 1000;
const N_PER_KN = 1000;
const KG_PER_TON = 1000;
const MM_PER_M = 1000;

/**
 * F/W bu aralığın dışına çıkınca iki ondalıkla yazılan oran "1,00" olmaktan çıkar. Bayraklar aynı
 * kenarlara bakar: uyarı, tablo satırının adı ve yazılan oran birbirini yalanlayamaz.
 */
const RATIO_PRINTS_ABOVE_ONE = 1.005;
const RATIO_PRINTS_BELOW_ONE = 0.995;

type NumberParamId = 'h' | 'a2';

const RANGES: Readonly<Record<NumberParamId, NumberRange>> = {
  h: { min: 1, max: 12, step: 0.1 },
  a2: { min: 0.1, max: 4.5, step: 0.1 },
};

export interface HydrostaticParams {
  fluid: LiquidId;
  /** Sıvı yüksekliği [m] */
  h: number;
  /** Üst bölümün kesit alanı [m²] */
  a2: number;
}

const DEFAULTS: HydrostaticParams = { fluid: 'water', h: 6, a2: HYDRO_BASE_AREA_M2 };

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNumberParamId(id: string): id is NumberParamId {
  return Object.hasOwn(RANGES, id);
}

/**
 * HESAP yolu için katı çözümleme: eksik parametre varsayılanla tamamlanır,
 * verilen değer olduğu gibi kullanılır (aralığa sıkıştırma yok), yanlış tip hata verir.
 */
export function parseHydrostaticParams(params: SimParams): HydrostaticParams {
  const fail = (id: string, expected: string): never => {
    throw new TypeError(`hydrostatic: "${id}" ${expected} olmalı (gelen: ${JSON.stringify(params[id])})`);
  };
  const number = (id: NumberParamId): number => {
    const value = params[id];
    if (value === undefined) return DEFAULTS[id];
    return isFiniteNumber(value) ? value : fail(id, 'sonlu bir sayı');
  };

  let fluid = DEFAULTS.fluid;
  if (params.fluid !== undefined) fluid = isLiquidId(params.fluid) ? params.fluid : fail('fluid', 'water ya da gasoline');

  return { fluid, h: number('h'), a2: number('a2') };
}

/**
 * ETKİLEŞİM yolu: `patch`i önceki duruma uygular, bozuk değeri önceki değerle onarır ve arayüz
 * aralığına sıkıştırır. Kaydırıcı adımına oturtmaz: gösteri animasyonu ara değerler yazar,
 * yarıda kesilirse oturtmayı depo yapar (`snapParam`).
 */
function applyPatch(patch: SimParams, previous?: SimParams): HydrostaticParams {
  const base: HydrostaticParams = previous ? applyPatch(previous) : DEFAULTS;
  const pick = (id: NumberParamId): number => {
    const value = patch[id];
    const { min, max } = RANGES[id];
    return Math.min(max, Math.max(min, isFiniteNumber(value) ? value : base[id]));
  };

  return {
    fluid: isLiquidId(patch.fluid) ? patch.fluid : base.fluid,
    h: pick('h'),
    a2: pick('a2'),
  };
}

export function toVesselInput(p: HydrostaticParams): SteppedVesselInput {
  return {
    density: LIQUIDS[p.fluid].density,
    level: p.h,
    baseArea: HYDRO_BASE_AREA_M2,
    bodyHeight: HYDRO_BODY_HEIGHT_M,
    upperArea: p.a2,
  };
}

function toQuantities(p: HydrostaticParams, r: SteppedVesselResult): SimQuantities {
  return {
    h: p.h,
    a2: p.a2,
    a1: HYDRO_BASE_AREA_M2,
    h1: HYDRO_BODY_HEIGHT_M,
    hUpper: r.upperLevel,
    stepArea: Math.abs(HYDRO_BASE_AREA_M2 - p.a2),
    rho: LIQUIDS[p.fluid].density,
    // Sayıca özgül ağırlıktır (kN/m³); metinde "her metre derinlik basınca … ekler" diye geçer.
    gradient: r.specificWeight / PA_PER_KPA,
    pBottom: r.bottomGauge / PA_PER_KPA,
    pBottomAbs: r.bottomAbsolute / PA_PER_KPA,
    pStep: r.stepGauge / PA_PER_KPA,
    pStepAbs: r.stepAbsolute / PA_PER_KPA,
    absRatio: r.absoluteRatio,
    waterHead: r.waterHead,
    mercuryHead: r.mercuryHead * MM_PER_M,
    volume: r.volume,
    columnVolume: r.columnVolume,
    mass: r.mass / KG_PER_TON,
    force: r.bottomForce / N_PER_KN,
    weight: r.weight / N_PER_KN,
    forceRatio: r.forceRatio,
    stepForce: Math.abs(r.wallForce) / N_PER_KN,
    equivalentMass: r.bottomForce / G / KG_PER_TON,
    forceAboveWeight: r.forceRatio > RATIO_PRINTS_ABOVE_ONE,
    forceBelowWeight: r.forceRatio < RATIO_PRINTS_BELOW_ONE,
  };
}

/** Açıklama, seçeneklerin vaat etmediği bir karşılaştırmayı önler: benzin sudan yalnızca hafiftir. */
const FLUID_PARAM: ChoiceParam = {
  id: 'fluid',
  kind: 'choice',
  label: 'Sıvı',
  symbol: 'ρ',
  options: [
    { value: 'water', label: 'Su' },
    { value: 'gasoline', label: 'Benzin' },
  ],
  // İpucu içerik şemasından geçmez; değer ile birim burada bağlanır ki satır sonunda ayrılmasın.
  hint: tieUnits('Bu modelde sıvılar yalnızca yoğunluklarıyla ayrılır: su 1000, benzin 750 kg/m³.'),
};

/** Sıvının seçimdeki adı ("Su", "Benzin"); çizim ve özet seçimle aynı adı kullanır. */
export function liquidLabel(fluid: LiquidId): string {
  return FLUID_PARAM.options.find((option) => option.value === fluid)?.label ?? fluid;
}

export const hydrostaticSim: SimDefinition = {
  key: 'hydrostatic',
  params: [
    { id: 'a2', kind: 'number', label: 'Üst bölüm kesit alanı', symbol: 'A₂', unit: 'm²', digits: 1 },
    { id: 'h', kind: 'number', label: 'Sıvı yüksekliği', symbol: 'h', unit: 'm', digits: 1 },
    FLUID_PARAM,
  ],
  // Basınçlar `pressure` türünde değil, iki ondalıklı kPa'dır: sayfanın anlattığı durumlar metindeki
  // sayıları basamağına kadar yazar (58,86 kPa; `pressure` 58,9 kPa yazardı). Kuvvetler de kN'dur;
  // koşullar, eksik bırakılmış örnek ve quiz aynı birimlerle çalışır.
  quantities: {
    h: { kind: 'number', label: 'Sıvı yüksekliği (tabanın serbest yüzeyden derinliği)', symbol: 'h', unit: 'm', digits: 1 },
    a2: { kind: 'number', label: 'Üst bölüm kesit alanı', symbol: 'A₂', unit: 'm²', digits: 1 },
    a1: { kind: 'number', label: 'Taban alanı', symbol: 'A₁', unit: 'm²', digits: 1, trimZeros: true },
    h1: { kind: 'number', label: 'Gövde yüksekliği', symbol: 'h₁', unit: 'm', digits: 1, trimZeros: true },
    hUpper: { kind: 'number', label: 'Üst bölümdeki sıvı yüksekliği', symbol: 'h − h₁', unit: 'm', digits: 1 },
    stepArea: { kind: 'number', label: 'Tavanın ya da basamağın alanı', symbol: '|A₁ − A₂|', unit: 'm²', digits: 1 },
    rho: { kind: 'number', label: 'Yoğunluk', symbol: 'ρ', unit: 'kg/m³', digits: 0, trimZeros: true },
    gradient: { kind: 'number', label: 'Metre başına basınç artışı', symbol: 'ρg × 1 m', unit: 'kPa', digits: 2 },
    pBottom: { kind: 'number', label: 'Taban basıncı (gösterge)', symbol: 'p (taban)', unit: 'kPa', digits: 2 },
    pBottomAbs: { kind: 'number', label: 'Taban basıncı (mutlak)', symbol: 'p (taban, mutlak)', unit: 'kPa', digits: 1 },
    pStep: { kind: 'number', label: 'Gövde tavanı hizasındaki basınç (gösterge)', symbol: 'p (tavan)', unit: 'kPa', digits: 2 },
    pStepAbs: {
      kind: 'number',
      label: 'Gövde tavanı hizasındaki basınç (mutlak)',
      symbol: 'p (tavan, mutlak)',
      unit: 'kPa',
      digits: 1,
    },
    absRatio: {
      kind: 'number',
      label: 'Tabandaki mutlak basıncın atmosfer basıncına oranı',
      symbol: 'mutlak basınç / atmosfer basıncı',
      digits: 2,
    },
    waterHead: {
      kind: 'number',
      label: 'Taban basıncının su sütunu karşılığı (basınç yükü)',
      symbol: 'h (su)',
      unit: 'm',
      digits: 2,
    },
    mercuryHead: { kind: 'number', label: 'Taban basıncının cıva sütunu karşılığı', symbol: 'h (cıva)', unit: 'mm', digits: 0 },
    volume: { kind: 'number', label: 'Depodaki sıvının hacmi', symbol: 'V', unit: 'm³', digits: 2, trimZeros: true },
    columnVolume: { kind: 'number', label: 'Kesikli sütunun hacmi', symbol: 'A₁h', unit: 'm³', digits: 2, trimZeros: true },
    mass: { kind: 'number', label: 'Depodaki sıvının kütlesi', symbol: 'm', unit: 'ton', digits: 2, trimZeros: true },
    force: { kind: 'number', label: 'Sıvının tabana uyguladığı kuvvet', symbol: 'F', unit: 'kN', digits: 2 },
    weight: { kind: 'number', label: 'Sıvının ağırlığı (terazinin gösterdiği)', symbol: 'W', unit: 'kN', digits: 2 },
    forceRatio: { kind: 'number', label: 'Tabandaki kuvvetin sıvının ağırlığına oranı', symbol: 'F/W', digits: 2 },
    stepForce: { kind: 'number', label: 'Tavanın ya da basamağın karşıladığı kuvvet', symbol: '|F − W|', unit: 'kN', digits: 2 },
    equivalentMass: {
      kind: 'number',
      label: 'Tabanı aynı kuvvetle itecek kütle',
      symbol: 'F/g',
      unit: 'ton',
      digits: 2,
      trimZeros: true,
    },
    forceAboveWeight: { kind: 'flag', label: 'Tabandaki kuvvet sıvının ağırlığından büyük', symbol: 'F > W' },
    forceBelowWeight: { kind: 'flag', label: 'Tabandaki kuvvet sıvının ağırlığından küçük', symbol: 'F < W' },
  },
  highlights: [
    { kind: 'static', label: 'basınç' },
    { kind: 'elevation', label: 'sıvı sütunu' },
  ],
  // Geçerlilik bildirimi yok: kaydırıcı aralıklarında model tam hidrostatiktir. İki bayrak bir
  // gözlemdir, geçersizlik değil.
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!isNumberParamId(id)) throw new Error(`hydrostatic: "${id}" sayısal bir parametre değil`);
    return RANGES[id];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params) {
    const typed = parseHydrostaticParams(params);
    return toQuantities(typed, solveSteppedVessel(toVesselInput(typed)));
  },
};
