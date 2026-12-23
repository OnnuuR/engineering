import { tieUnits } from '@/lib/format';
import { shareOfPerfect, treeSpacing, yieldStrength } from '@/lib/physics/dislocation';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Kayma düzleminde yürüyen dislokasyon ve önündeki orman (`physics/dislocation.ts`): iri taneli saf bakır, oda sıcaklığı.
 * Öğrenci dislokasyon yoğunluğunu ve uygulanan gerilmeyi seçer. Gerilme akma dayanımını aşınca ip geçer. Model bütün
 * aralıkta geçerlidir: uyarı yoktur.
 */
export interface DislocationParams {
  /** Dislokasyon yoğunluğu ρ_d [km/mm³] */
  density: number;
  /** Uygulanan çekme gerilmesi σ [MPa] */
  stress: number;
}

const RANGES: Readonly<Record<keyof DislocationParams, NumberRange>> = {
  // 9'luk adım 1, 10, 100 ve 1000'in dördüne de uğrar; klavyeyle 111 basışta baştan sona gidilir.
  density: { min: 1, max: 1000, step: 9 },
  stress: { min: 0, max: 400, step: 10 },
};
const DEFAULTS: DislocationParams = { density: 1000, stress: 150 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseDislocationParams(params: SimParams): DislocationParams {
  const read = (id: keyof DislocationParams, least: number): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (isFiniteNumber(value) && value >= least) return value;
    throw new TypeError(`dislocation: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return { density: read('density', Number.MIN_VALUE), stress: read('stress', 0) };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;
const DENSITY = number('Dislokasyon yoğunluğu', 'ρ_d', 'km/mm³', 0);
const STRESS = number('Uygulanan gerilme', 'σ', 'MPa', 0);

export const dislocationSim: SimDefinition = {
  key: 'dislocation',
  params: [
    { ...DENSITY, id: 'density', hint: tieUnits("1 mm³ bakırdaki toplam dislokasyon boyu; her 1 km'si, kenarı 1 µm olan karede bir ağaçtır.") },
    {
      ...STRESS,
      id: 'stress',
      // Sahne geçmişi tutmaz: gerilme akma dayanımına inince boya silinir. Kaymanın geri alındığı sanılmasın.
      hint: 'Çekme gerilmesi. İri taneli saf bakır, oda sıcaklığı. Azaltırsan yeni bir iple başlarsın: kaymış bölge yük kalkınca eski hâline dönmez.',
    },
  ],
  quantities: {
    density: DENSITY,
    stress: STRESS,
    strength: number('Akma dayanımı', 'σ_akma', 'MPa', 1),
    spacing: number('Ağaç aralığı', '1/√ρ_d', 'nm', 0),
    share: number('Kusursuz kristalin dayanımına oranı', '', '%', 2),
    /** Gerilme akma dayanımını aştı: ip ormandan geçer */
    passes: { kind: 'flag', label: 'İp geçer', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'density' || id === 'stress') return RANGES[id];
    throw new Error(`dislocation: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: keyof DislocationParams): number => toRange([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { density: pick('density'), stress: pick('stress') };
  },
  solve(params): SimQuantities {
    const { density, stress } = parseDislocationParams(params);
    // Gerilme, tabloda yazan (0,1 MPa'ya yuvarlanmış) dayanımla karşılaştırılır: "200,0 MPa" yazan bakır 200 MPa'da akmaz.
    const strength = Math.round(yieldStrength(density) * 10) / 10;
    return { density, stress, strength, spacing: 1000 * treeSpacing(density), share: 100 * shareOfPerfect(strength), passes: stress > strength };
  },
};
