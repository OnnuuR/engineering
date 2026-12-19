import { FLUIDS, isFluidId, type FluidId } from '@/lib/physics/fluids';
import { solveVenturi, type VenturiInput, type VenturiResult } from '@/lib/physics/venturi';
import type { ChoiceParam, NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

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

const RANGES: Record<string, NumberRange> = {
  a2: { min: 2, max: VENTURI_A1_CM2, step: 0.5 },
  v1: { min: 0.2, max: 6, step: 0.1 },
};

export interface VenturiParams {
  fluid: FluidId;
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

function clamp(value: number, { min, max }: NumberRange): number {
  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function rangeFor(id: string, fluid: FluidId, p1Range: Record<FluidId, NumberRange>): NumberRange {
  if (id === 'p1') return p1Range[fluid];
  const range = RANGES[id];
  if (!range) throw new Error(`venturi: "${id}" sayısal bir parametre değil`);
  return range;
}

/**
 * HESAP yolu için katı çözümleme: eksik parametre varsayılanla tamamlanır,
 * verilen değer olduğu gibi kullanılır (aralığa sıkıştırma yok), yanlış tip hata verir.
 */
export function parseVenturiParams(params: SimParams): VenturiParams {
  const fail = (id: string, expected: string): never => {
    throw new TypeError(`venturi: "${id}" ${expected} olmalı (gelen: ${JSON.stringify(params[id])})`);
  };
  const number = (id: 'v1' | 'a2' | 'p1', fallback: number): number => {
    const value = params[id];
    if (value === undefined) return fallback;
    return isFiniteNumber(value) ? value : fail(id, 'sonlu bir sayı');
  };

  let fluid = DEFAULTS.fluid;
  if (params.fluid !== undefined) fluid = isFluidId(params.fluid) ? params.fluid : fail('fluid', 'water, air ya da oil');
  if (params.loss !== undefined && typeof params.loss !== 'boolean') fail('loss', 'true ya da false');

  return {
    fluid,
    v1: number('v1', DEFAULTS.v1),
    a2: number('a2', DEFAULTS.a2),
    p1: number('p1', P1_DEFAULT[fluid]),
    loss: params.loss === true,
  };
}

/**
 * ETKİLEŞİM yolu: `patch`i önceki duruma uygular, bozuk değeri önceki değerle
 * onarır ve arayüz aralığına sıkıştırır.
 */
function applyPatch(patch: SimParams, p1Range: Record<FluidId, NumberRange>, previous?: SimParams): VenturiParams {
  const base: VenturiParams = previous ? applyPatch(previous, p1Range) : DEFAULTS;
  const fluid = isFluidId(patch.fluid) ? patch.fluid : base.fluid;
  const pick = (id: 'v1' | 'a2') => clamp(isFiniteNumber(patch[id]) ? patch[id] : base[id], rangeFor(id, fluid, p1Range));

  // Akışkan değişince giriş basıncı yeni akışkanın varsayılanına döner (su 50 kPa,
  // hava 200 Pa: ölçekler farklı). Değişiklik basıncı açıkça veriyorsa o geçerlidir.
  const p1 = isFiniteNumber(patch.p1) ? patch.p1 : fluid !== base.fluid ? P1_DEFAULT[fluid] : base.p1;

  return {
    fluid,
    v1: pick('v1'),
    a2: pick('a2'),
    p1: clamp(p1, rangeFor('p1', fluid, p1Range)),
    loss: typeof patch.loss === 'boolean' ? patch.loss : base.loss,
  };
}

export function toVenturiInput(p: VenturiParams): VenturiInput {
  return {
    fluid: FLUIDS[p.fluid],
    v1: p.v1,
    a1: VENTURI_A1_CM2 * CM2_TO_M2,
    a2: p.a2 * CM2_TO_M2,
    p1Gauge: p.p1,
    lossFraction: p.loss ? VENTURI_LOSS_FRACTION : 0,
  };
}

/** Dairesel kesit çapı [cm], alan [cm²] verildiğinde. */
function diameterCm(areaCm2: number): number {
  return Math.sqrt((4 * areaCm2) / Math.PI);
}

function toQuantities(p: VenturiParams, r: VenturiResult): SimQuantities {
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
    rho: FLUIDS[p.fluid].density,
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

/** Venturi tanımı, verilen giriş basıncı aralığıyla. Aralık dışında iki tanım aynıdır. */
function defineVenturi(p1Range: Record<FluidId, NumberRange>): SimDefinition {
  return {
    key: 'venturi',
    params: [
      FLUID_PARAM,
      { id: 'a2', kind: 'number', label: 'Boğaz kesit alanı', symbol: 'A₂', unit: 'cm²', digits: 1 },
      { id: 'v1', kind: 'number', label: 'Giriş hızı', symbol: 'v₁', unit: 'm/s', digits: 1 },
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
    // Giriş basıncı farkta sadeleşir; ölçeği etkilemez, sabit kalması gerekmez. İki seçenek de
    // sütunların yerini alır: birlikte açılamaz.
    viewOptions: {
      probes: { fixed: ['fluid', 'p1'] },
      meter: { fixed: ['fluid', 'a2'], excludes: ['probes'] },
    },
    defaults: () => ({ ...DEFAULTS }),
    range(id, params) {
      return rangeFor(id, isFluidId(params.fluid) ? params.fluid : DEFAULTS.fluid, p1Range);
    },
    normalize(patch, previous) {
      return { ...applyPatch(patch, p1Range, previous) };
    },
    solve(params) {
      const typed = parseVenturiParams(params);
      return toQuantities(typed, solveVenturi(toVenturiInput(typed)));
    },
    forView(view) {
      return view.meter === true ? venturiMeterSim : venturiSim;
    },
  };
}

export const venturiSim: SimDefinition = defineVenturi(P1_RANGE);
/** Fark basınç göstergeli sayfanın tanımı: yalnızca suyun giriş basıncı aralığı geniştir. */
const venturiMeterSim: SimDefinition = defineVenturi(METER_P1_RANGE);
