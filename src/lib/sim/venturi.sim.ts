import { isa } from '@/lib/physics/atmosphere';
import { FLUIDS, type Fluid, type FluidId } from '@/lib/physics/fluids';
import { solveVenturi, type VenturiInput, type VenturiResult } from '@/lib/physics/venturi';
import type { ChoiceParam, NumberParam, NumberRange, QuantityMeta, SimDefinition, SimParams, SimQuantities } from './types';

/** Giriş kesiti sabittir; öğrenci yalnızca boğazı değiştirir. */
export const VENTURI_A1_CM2 = 50;

const CM2_TO_M2 = 1e-4;

/** Klasik Venturi için temsili kalıcı kayıp: giriş-boğaz basınç farkının %10'u (tipik aralık %5-20). */
export const VENTURI_LOSS_FRACTION = 0.1;

const P1_DEFAULT: Record<FluidId, number> = { water: 50_000, oil: 50_000, air: 200 };
const P1_RANGE: Record<FluidId, NumberRange> = {
  water: { min: 0, max: 200_000, step: 1000 },
  oil: { min: 0, max: 200_000, step: 1000 },
  air: { min: 0, max: 2000, step: 10 },
};

/**
 * Fark basınç göstergeli sayfanın (`sim.view.meter`) giriş basıncı aralığı: suda üst sınır 400 kPa.
 * O sayfa hattın basıncını bir hazır ayarla 200 kPa'dan 400 kPa'ya çıkarır ve farkın değişmediğini
 * gösterir; p₁ orada kontrol değildir. Öbür sayfalar (Bernoulli'nin "Gelişmiş" kaydırıcısı) eski
 * aralığı kullanır: aralık sayfanın tanımıdır (`venturiSim.forView`), bütün sayfaların değil.
 */
const METER_P1_RANGE: Record<FluidId, NumberRange> = {
  ...P1_RANGE,
  water: { min: 0, max: 400_000, step: 1000 },
};

type NumberId = 'a2' | 'v1';

const RANGES: Record<NumberId, NumberRange> = {
  a2: { min: 2, max: VENTURI_A1_CM2, step: 0.5 },
  v1: { min: 0.2, max: 6, step: 0.1 },
};

/** `F`: tanımın akışkan kimlikleri. Pitot tanımının akışkanları irtifalardır (`AltitudeId`). */
export interface VenturiParams<F extends string = FluidId> {
  fluid: F;
  /** Giriş hızı [m/s] */
  v1: number;
  /** Boğaz kesit alanı [cm²] */
  a2: number;
  /** Giriş gösterge basıncı [Pa] */
  p1: number;
  /** Gerçek akışkan: kalıcı kayıp açık mı? */
  loss: boolean;
}

const DEFAULTS: VenturiParams = {
  fluid: 'water',
  v1: 2,
  a2: VENTURI_A1_CM2,
  p1: P1_DEFAULT.water,
  loss: false,
};

/**
 * Bir tanımın akışkan tablosu: seçilebilen akışkanlar, ayrıştırma hatasında beklenen değerler,
 * giriş basıncının akışkana göre varsayılanı ve aralığı. Tablo tanımın kendisidir: bir tanımın
 * akışkanı öbür tanımda ayrıştırmada da reddedilir (Pitot sayfasının irtifaları öbür sayfalarda,
 * su ve yağ Pitot sayfasında geçmez).
 */
interface FluidTable<F extends string> {
  fluids: Readonly<Record<F, Fluid>>;
  /** Hata iletisinde beklenen değerler, ör. "water, air ya da oil" */
  expected: string;
  p1Default: Readonly<Record<F, number>>;
  p1Range: Readonly<Record<F, NumberRange>>;
}

const BASE_FLUIDS: FluidTable<FluidId> = {
  fluids: FLUIDS,
  expected: 'water, air ya da oil',
  p1Default: P1_DEFAULT,
  p1Range: P1_RANGE,
};

function isMember<F extends string>(table: FluidTable<F>, value: unknown): value is F {
  return typeof value === 'string' && Object.hasOwn(table.fluids, value);
}

function clamp(value: number, { min, max }: NumberRange): number {
  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Bir tanımın ayrıştırma ve onarma için bildiği her şey. */
interface Variant<F extends string> {
  table: FluidTable<F>;
  ranges: Readonly<Record<NumberId, NumberRange>>;
  defaults: VenturiParams<F>;
}

const BASE: Variant<FluidId> = { table: BASE_FLUIDS, ranges: RANGES, defaults: DEFAULTS };

function rangeFor<F extends string>(variant: Variant<F>, id: string, fluid: F): NumberRange {
  if (id === 'p1') return variant.table.p1Range[fluid];
  const range = Object.hasOwn(variant.ranges, id) ? variant.ranges[id as NumberId] : undefined;
  if (!range) throw new Error(`venturi: "${id}" sayısal bir parametre değil`);
  return range;
}

/**
 * HESAP yolu için katı çözümleme: eksik parametre varsayılanla tamamlanır,
 * verilen değer olduğu gibi kullanılır (aralığa sıkıştırma yok), yanlış tip hata verir.
 */
function parseWith<F extends string>(variant: Variant<F>, params: SimParams): VenturiParams<F> {
  const { table, defaults } = variant;
  const fail = (id: string, expected: string): never => {
    throw new TypeError(`venturi: "${id}" ${expected} olmalı (gelen: ${JSON.stringify(params[id])})`);
  };
  const number = (id: 'v1' | 'a2' | 'p1', fallback: number): number => {
    const value = params[id];
    if (value === undefined) return fallback;
    return isFiniteNumber(value) ? value : fail(id, 'sonlu bir sayı');
  };

  let fluid = defaults.fluid;
  if (params.fluid !== undefined) fluid = isMember(table, params.fluid) ? params.fluid : fail('fluid', table.expected);
  if (params.loss !== undefined && typeof params.loss !== 'boolean') fail('loss', 'true ya da false');

  return {
    fluid,
    v1: number('v1', defaults.v1),
    a2: number('a2', defaults.a2),
    p1: number('p1', table.p1Default[fluid]),
    loss: params.loss === true,
  };
}

/** Su, hava ve yağ tanımlarının (Bernoulli, ölçme tüpleri, fark göstergesi) katı çözümlemesi. */
export function parseVenturiParams(params: SimParams): VenturiParams {
  return parseWith(BASE, params);
}

/**
 * ETKİLEŞİM yolu: `patch`i önceki duruma uygular, bozuk değeri önceki değerle
 * onarır ve arayüz aralığına sıkıştırır.
 */
function applyPatch<F extends string>(variant: Variant<F>, patch: SimParams, previous?: SimParams): VenturiParams<F> {
  const { table } = variant;
  const base: VenturiParams<F> = previous ? applyPatch(variant, previous) : variant.defaults;
  const fluid = isMember(table, patch.fluid) ? patch.fluid : base.fluid;
  const pick = (id: NumberId) => clamp(isFiniteNumber(patch[id]) ? patch[id] : base[id], rangeFor(variant, id, fluid));

  // Akışkan değişince giriş basıncı yeni akışkanın varsayılanına döner (su 50 kPa,
  // hava 200 Pa: ölçekler farklı). Değişiklik basıncı açıkça veriyorsa o geçerlidir.
  const p1 = isFiniteNumber(patch.p1) ? patch.p1 : fluid !== base.fluid ? table.p1Default[fluid] : base.p1;

  return {
    fluid,
    v1: pick('v1'),
    a2: pick('a2'),
    p1: clamp(p1, rangeFor(variant, 'p1', fluid)),
    loss: typeof patch.loss === 'boolean' ? patch.loss : base.loss,
  };
}

function inputOf(fluid: Fluid, p: VenturiParams<string>): VenturiInput {
  return {
    fluid,
    v1: p.v1,
    a1: VENTURI_A1_CM2 * CM2_TO_M2,
    a2: p.a2 * CM2_TO_M2,
    p1Gauge: p.p1,
    lossFraction: p.loss ? VENTURI_LOSS_FRACTION : 0,
  };
}

export function toVenturiInput(p: VenturiParams): VenturiInput {
  return inputOf(FLUIDS[p.fluid], p);
}

/** Dairesel kesit çapı [cm], alan [cm²] verildiğinde. */
function diameterCm(areaCm2: number): number {
  return Math.sqrt((4 * areaCm2) / Math.PI);
}

function toQuantities(p: VenturiParams<string>, r: VenturiResult, density: number): SimQuantities {
  return {
    v1: r.v1,
    v2: r.v2,
    v3: r.v3,
    a1: VENTURI_A1_CM2,
    a2: p.a2,
    d1: diameterCm(VENTURI_A1_CM2),
    d2: diameterCm(p.a2),
    areaRatio: r.areaRatio,
    diameterRatio: r.diameterRatio,
    // Süreklilikten: v2/v1 = A1/A2 ve q2/q1 = (A1/A2)². v1 = 0 olsa bile tanımlıdır.
    velRatio: r.areaRatio,
    dynRatio: r.areaRatio * r.areaRatio,
    q: r.flowRate * 1000,
    rho: density,
    p1: r.p1Gauge,
    p2: r.p2Gauge,
    p3: r.p3Gauge,
    p2Abs: r.p2Abs,
    dyn1: r.dyn1,
    dyn2: r.dyn2,
    dyn3: r.dyn3,
    total: r.total1,
    total3: r.total3,
    deltaP: r.deltaP,
    headDrop: r.headDrop,
    lossPressure: r.loss,
    mach2: r.mach2,
    belowAtmosphere: r.belowAtmosphere,
    cavitating: r.cavitating,
    unphysical: r.unphysical,
    compressibilityWarning: r.compressibilityWarning,
  };
}

/**
 * Akışkan seçimi. Açıklama, seçeneklerin vaat etmediği bir karşılaştırmayı önler:
 * model sürtünmesizdir, "Yağ" sudan yalnızca yoğunluğuyla ayrılır ve buhar basıncı
 * tanımlı olmadığı için kavitasyona girmez.
 */
const FLUID_PARAM: ChoiceParam = {
  id: 'fluid',
  kind: 'choice',
  label: 'Akışkan',
  symbol: 'ρ',
  options: [
    { value: 'water', label: 'Su' },
    { value: 'air', label: 'Hava' },
    { value: 'oil', label: 'Yağ' },
  ],
  hint: 'Bu modelde viskozite hesaba katılmaz: yağ sudan yalnızca yoğunluğuyla ayrılır; kavitasyon uyarısı da yalnızca suda çıkar.',
};

const V1_PARAM: NumberParam = { id: 'v1', kind: 'number', label: 'Giriş hızı', symbol: 'v₁', unit: 'm/s', digits: 1 };

/**
 * Bir sayfa ailesinin tanımı. Akışkan tablosu, sayısal aralıklar ve varsayılanlar `variant`tan
 * gelir; Pitot tanımı ayrıca akışkan seçiminin ve hız kaydırıcısının adını değiştirir ve kendi
 * büyüklüklerini ekler (`extra`). Öbür her şey bütün tanımlarda aynıdır.
 */
interface Definition<F extends string> extends Variant<F> {
  fluidParam: ChoiceParam;
  v1Param: NumberParam;
  extra?: {
    quantities: Readonly<Record<string, QuantityMeta>>;
    solve(p: VenturiParams<F>, result: VenturiResult): SimQuantities;
  };
}

function defineVenturi<F extends string>(definition: Definition<F>): SimDefinition {
  const { table, defaults, extra } = definition;
  return {
    key: 'venturi',
    params: [
      definition.fluidParam,
      { id: 'a2', kind: 'number', label: 'Boğaz kesit alanı', symbol: 'A₂', unit: 'cm²', digits: 1 },
      definition.v1Param,
      { id: 'p1', kind: 'number', label: 'Giriş basıncı (gösterge)', symbol: 'p₁', unit: 'Pa', digits: 0 },
      {
        id: 'loss',
        kind: 'toggle',
        // Kayıp boru sürtünmesi değil, difüzördeki yerel kayıptır: düz boruda sıfırdır.
        label: 'Gerçek akışkan (difüzör kaybı)',
        symbol: 'h_L',
        hint: "Boğazdan sonra genişleyen bölümde (difüzör) giriş-boğaz basınç farkının %10'u geri kazanılamaz; buna kalıcı kayıp denir (klasik Venturi için tipik değer %5-20).",
      },
    ],
    quantities: {
      v1: { kind: 'number', label: 'Giriş hızı', symbol: 'v₁', unit: 'm/s', digits: 2 },
      v2: { kind: 'number', label: 'Boğaz hızı', symbol: 'v₂', unit: 'm/s', digits: 2 },
      v3: { kind: 'number', label: 'Çıkış hızı', symbol: 'v₃', unit: 'm/s', digits: 2 },
      a1: { kind: 'number', label: 'Giriş kesit alanı', symbol: 'A₁', unit: 'cm²', digits: 1 },
      a2: { kind: 'number', label: 'Boğaz kesit alanı', symbol: 'A₂', unit: 'cm²', digits: 1 },
      d1: { kind: 'number', label: 'Giriş çapı', symbol: 'd₁', unit: 'cm', digits: 2 },
      d2: { kind: 'number', label: 'Boğaz çapı', symbol: 'd₂', unit: 'cm', digits: 2 },
      areaRatio: { kind: 'number', label: 'Alan oranı', symbol: 'A₁/A₂', digits: 2 },
      diameterRatio: { kind: 'number', label: 'Çap oranı', symbol: 'd₂/d₁', digits: 2 },
      velRatio: { kind: 'number', label: 'Hız oranı', symbol: 'v₂/v₁', digits: 2 },
      // İki ondalık: oran (A₁/A₂)² diye anlatılır ve 2,50² = 6,25'tir; tek ondalık "6,3" yazardı.
      dynRatio: { kind: 'number', label: 'Dinamik basınç oranı', symbol: 'q₂/q₁', digits: 2, trimZeros: true },
      q: { kind: 'number', label: 'Debi', symbol: 'Q', unit: 'L/s', digits: 2 },
      rho: { kind: 'number', label: 'Yoğunluk', symbol: 'ρ', unit: 'kg/m³', digits: 1, trimZeros: true },
      p1: { kind: 'pressure', label: 'Giriş statik basıncı', symbol: 'p₁' },
      p2: { kind: 'pressure', label: 'Boğaz statik basıncı', symbol: 'p₂' },
      p3: { kind: 'pressure', label: 'Çıkış statik basıncı', symbol: 'p₃' },
      p2Abs: { kind: 'pressure', label: 'Boğaz mutlak basıncı', symbol: 'p₂,mutlak' },
      dyn1: { kind: 'pressure', label: 'Giriş dinamik basıncı', symbol: '½ρv₁²' },
      dyn2: { kind: 'pressure', label: 'Boğaz dinamik basıncı', symbol: '½ρv₂²' },
      dyn3: { kind: 'pressure', label: 'Çıkış dinamik basıncı', symbol: '½ρv₃²' },
      total: { kind: 'pressure', label: 'Toplam (durma) basıncı', symbol: 'p₀' },
      total3: { kind: 'pressure', label: 'Çıkıştaki toplam basınç', symbol: 'p₀,₃' },
      deltaP: { kind: 'pressure', label: 'Basınç düşüşü', symbol: 'Δp' },
      headDrop: { kind: 'number', label: 'Basınç düşüşü (akışkan sütunu)', symbol: 'Δh', unit: 'm', digits: 2 },
      lossPressure: { kind: 'pressure', label: 'Kalıcı basınç kaybı', symbol: 'Δp_kayıp' },
      mach2: { kind: 'number', label: 'Boğazda Mach sayısı', symbol: 'Ma₂', digits: 2 },
      belowAtmosphere: { kind: 'flag', label: 'Boğaz basıncı atmosfer basıncının altında', symbol: 'p₂ < 0' },
      cavitating: { kind: 'flag', label: 'Kavitasyon', symbol: 'p₂ ≤ p_v' },
      unphysical: { kind: 'flag', label: 'Model geçersiz', symbol: 'p₂,mutlak ≤ 0' },
      compressibilityWarning: { kind: 'flag', label: 'Sıkıştırılabilirlik uyarısı', symbol: 'Ma₂ > 0,3' },
      ...extra?.quantities,
    },
    highlights: [
      { kind: 'static', label: 'statik basınç' },
      { kind: 'dynamic', label: 'dinamik basınç' },
      { kind: 'elevation', label: 'yükseklik' },
    ],
    // Kavitasyonda ve mutlak sıfırın altında boğaz basıncı gerçek bir okuma değildir; ondan türeyen
    // değerler de öyle. Ma > 0,3 iken sonuç imkânsız değil ama yanlıştır.
    validity: {
      invalidWhen: ['cavitating', 'unphysical'],
      doubtfulWhen: ['compressibilityWarning'],
      affected: ['p2', 'deltaP', 'headDrop'],
      note: 'Bu ayarlarda model geçerli değil: aşağıdaki boğaz basıncı gerçek bir değer değil, denklemin geçerlilik sınırının dışında verdiği sayıdır. Nedeni simülasyondaki uyarıda yazıyor.',
    },
    // Ölçme tüplerinin ölçeği sabittir ve p₁ + ½ρv₁,max² üstünden kurulur: giriş basıncı ya da
    // akışkan sayfada değişirse ölçek de değişir, tüplerdeki düzey basınçla birlikte kayardı.
    // Fark göstergesinin ölçeği ½ρv₁,max²[(A₁/A₂)² − 1] üstünden kurulur: akışkan ve boğaz sabit kalır.
    // Giriş basıncı farkta sadeleşir; ölçeği etkilemez, sabit kalması gerekmez. Pitot sondası düz
    // boruda (boğaz yok), hattın basıncı sıfırken ve kayıpsız durur; irtifa kontroldür. Üç seçenek
    // de sütunların yerini alır: ikisi birlikte açılamaz.
    viewOptions: {
      probes: { fixed: ['fluid', 'p1'] },
      meter: { fixed: ['fluid', 'a2'], excludes: ['probes'] },
      pitot: { fixed: ['a2', 'p1', 'loss'], excludes: ['probes', 'meter'] },
    },
    defaults: () => ({ ...defaults }),
    range(id, params) {
      return rangeFor(definition, id, isMember(table, params.fluid) ? params.fluid : defaults.fluid);
    },
    normalize(patch, previous) {
      return { ...applyPatch(definition, patch, previous) };
    },
    solve(params) {
      const typed = parseWith(definition, params);
      const result = solveVenturi(inputOf(table.fluids[typed.fluid], typed));
      const quantities = toQuantities(typed, result, table.fluids[typed.fluid].density);
      return extra ? { ...quantities, ...extra.solve(typed, result) } : quantities;
    },
    forView(view) {
      return view.pitot === true ? venturiPitotSim : view.meter === true ? venturiMeterSim : venturiSim;
    },
  };
}

const BASE_DEFINITION: Definition<FluidId> = { ...BASE, fluidParam: FLUID_PARAM, v1Param: V1_PARAM };

export const venturiSim: SimDefinition = defineVenturi(BASE_DEFINITION);
/** Fark basınç göstergeli sayfanın tanımı: yalnızca suyun giriş basıncı aralığı geniştir. */
const venturiMeterSim: SimDefinition = defineVenturi({
  ...BASE_DEFINITION,
  table: { ...BASE_FLUIDS, p1Range: METER_P1_RANGE },
});

// ------------------------------------------------------------------ Pitot

/**
 * Pitot sondalı sayfanın (`sim.view.pitot`) akışkanları: standart atmosferde üç irtifanın havası.
 * Kimlikler yalnızca bu tanımda geçerlidir; genel akışkan listesi (`FLUIDS`) değişmez.
 */
export const PITOT_ALTITUDE_KM = { isa0: 0, isa3: 3, isa6: 6 } as const;
export type AltitudeId = keyof typeof PITOT_ALTITUDE_KM;
const ALTITUDE_IDS = Object.keys(PITOT_ALTITUDE_KM) as AltitudeId[];

function altitudeAir(id: AltitudeId): Fluid {
  const state = isa(PITOT_ALTITUDE_KM[id]);
  // Akışkan her irtifada havadır: yalnızca yoğunluk ve ses hızı irtifaya göre değişir.
  return { id: 'air', density: state.density, vaporPressure: null, soundSpeed: state.soundSpeed, isGas: true };
}

const PITOT_FLUIDS: FluidTable<AltitudeId> = {
  fluids: Object.fromEntries(ALTITUDE_IDS.map((id) => [id, altitudeAir(id)])) as Record<AltitudeId, Fluid>,
  expected: 'isa0, isa3 ya da isa6',
  // Sondanın yanındaki delikler dış (statik) basıncı okur: gösterge basıncı sıfırdır ve farkta
  // sadeleşir. Sayfada sabittir (`viewOptions.pitot.fixed`); aralık havanınkidir.
  p1Default: { isa0: 0, isa3: 0, isa6: 0 },
  p1Range: { isa0: P1_RANGE.air, isa3: P1_RANGE.air, isa6: P1_RANGE.air },
};

/** Göstergenin bölmelendiği yoğunluk [kg/m³]: deniz seviyesindeki standart hava, ρ₀. */
export const PITOT_CAL_DENSITY = PITOT_FLUIDS.fluids.isa0.density;
/** Pitot sayfasının gerçek hava hızı aralığı [m/s]: her irtifada Ma < 0,3. */
export const PITOT_V1_RANGE: NumberRange = { min: 10, max: 80, step: 1 };

/** Farkı [Pa] deniz seviyesi yoğunluğuyla hıza çevirir: göstergenin yazısı, √(2Δp/ρ₀). */
export function indicatedAirspeed(dp: number): number {
  return Math.sqrt((2 * Math.max(0, dp)) / PITOT_CAL_DENSITY);
}

const PITOT_FLUID_PARAM: ChoiceParam = {
  id: 'fluid',
  kind: 'choice',
  label: 'İrtifa',
  symbol: 'h',
  options: [
    { value: 'isa0', label: '0 km' },
    { value: 'isa3', label: '3 km' },
    { value: 'isa6', label: '6 km' },
  ],
  hint: '0 km deniz seviyesidir. Standart atmosfer: yükseldikçe hava soğur ve seyrelir; akışkan her irtifada havadır.',
};

/** Pitot sayfasının katı çözümlemesi: akışkan yalnızca bir irtifa olabilir. */
export function parsePitotParams(params: SimParams): VenturiParams<AltitudeId> {
  return parseWith(PITOT_DEFINITION, params);
}

export function toPitotInput(p: VenturiParams<AltitudeId>): VenturiInput {
  return inputOf(PITOT_FLUIDS.fluids[p.fluid], p);
}

const PITOT_DEFINITION: Definition<AltitudeId> = {
  table: PITOT_FLUIDS,
  ranges: { ...RANGES, v1: PITOT_V1_RANGE },
  defaults: { fluid: 'isa6', v1: 50, a2: VENTURI_A1_CM2, p1: 0, loss: false },
  fluidParam: PITOT_FLUID_PARAM,
  v1Param: { ...V1_PARAM, label: 'Gerçek hava hızı', symbol: 'V' },
  extra: {
    quantities: {
      v1: { kind: 'number', label: 'Gerçek hava hızı', symbol: 'V', unit: 'm/s', digits: 1 },
      rho: { kind: 'number', label: 'Yoğunluk', symbol: 'ρ', unit: 'kg/m³', digits: 3 },
      mach2: { kind: 'number', label: 'Mach sayısı', symbol: 'Ma', digits: 2 },
      vIndicated: { kind: 'number', label: 'Gösterge hızı', symbol: 'V_g', unit: 'm/s', digits: 1 },
      vLag: { kind: 'number', label: 'Gerçek hızın gösterge hızını aşan kısmı', symbol: 'V − V_g', unit: 'm/s', digits: 1 },
      indicatedRatio: { kind: 'number', label: 'Gösterge oranı', symbol: 'V_g/V', digits: 2 },
      soundSpeed: { kind: 'number', label: 'Ses hızı', symbol: 'a', unit: 'm/s', digits: 1 },
    },
    solve(p, result) {
      const vIndicated = indicatedAirspeed(result.dyn1);
      const fluid = PITOT_FLUIDS.fluids[p.fluid];
      return {
        vIndicated,
        vLag: p.v1 - vIndicated,
        // V_g/V = √(ρ/ρ₀); hız sıfırken de tanımlıdır.
        indicatedRatio: p.v1 > 0 ? vIndicated / p.v1 : Math.sqrt(fluid.density / PITOT_CAL_DENSITY),
        soundSpeed: fluid.soundSpeed,
      };
    },
  },
};

/**
 * Pitot sondalı sayfanın tanımı. Akışkan HAVADIR ve seçilen şey irtifadır: standart atmosferde
 * 0, 3 ve 6 km (`atmosphere.ts`). Hız aralığı 10-80 m/s; her irtifada o irtifanın ses hızıyla
 * Ma ≤ 0,26 kalır, sıkıştırılabilirlik uyarısı hiç çıkmaz. Gösterge deniz seviyesindeki standart
 * hava için bölmelenmiştir: vIndicated = √(2Δp/ρ₀) = V·√(ρ/ρ₀).
 */
const venturiPitotSim: SimDefinition = defineVenturi(PITOT_DEFINITION);
