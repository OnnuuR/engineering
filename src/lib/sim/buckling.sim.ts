import {
  END_FACTORS,
  MATERIALS,
  SECTIONS,
  growthFactor,
  solveColumn,
  type EndsId,
  type MaterialId,
  type SectionId,
} from '@/lib/physics/buckling';
import { formatById } from './display';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Euler burkulması: basılan narin kolon. Birincil kontroller yük, boy ve uç bağlantıları; kesit ve malzeme
 * "Gelişmiş" altındadır. Bodur kolonda (λ < λ_s) Euler geçersizdir: kritik yük ve ona bağlı büyüklükler `NaN`.
 */
const LOAD_RANGE: NumberRange = { min: 0, max: 80, step: 0.5 };
const LENGTH_RANGE: NumberRange = { min: 0.5, max: 2, step: 0.1 };

/** Bu orandan sonra kolon burkulmuş sayılır: tablo oranı 1,00 yazdığı anda durum da "burkuldu" der. */
export const BUCKLED_FROM = 0.995;
/** Büyüme bundan çoksa sayısı yazılmaz, çizilen sapma da artmaz (gerçek kolonda akma çoktan başlamıştır). */
export const GROWTH_SHOWN = 11;

export interface BucklingParams {
  load: number;
  length: number;
  ends: EndsId;
  section: SectionId;
  material: MaterialId;
}

const DEFAULTS: BucklingParams = { load: 2, length: 1, ends: 'pinned', section: 'round', material: 'strong' };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isKey = <T extends string>(table: Readonly<Record<T, unknown>>, value: unknown): value is T =>
  typeof value === 'string' && Object.hasOwn(table, value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseBucklingParams(params: SimParams): BucklingParams {
  const bad = (id: string): never => {
    throw new TypeError(`buckling: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { load = DEFAULTS.load, length = DEFAULTS.length, ends = DEFAULTS.ends, section = DEFAULTS.section, material = DEFAULTS.material } = params;
  return {
    load: isFiniteNumber(load) && load >= 0 ? load : bad('load'),
    length: isFiniteNumber(length) && length > 0 ? length : bad('length'),
    ends: isKey(END_FACTORS, ends) ? ends : bad('ends'),
    section: isKey(SECTIONS, section) ? section : bad('section'),
    material: isKey(MATERIALS, material) ? material : bad('material'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): BucklingParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return {
    load: toRange(isFiniteNumber(patch.load) ? patch.load : base.load, LOAD_RANGE),
    length: toRange(isFiniteNumber(patch.length) ? patch.length : base.length, LENGTH_RANGE),
    ends: isKey(END_FACTORS, patch.ends) ? patch.ends : base.ends,
    section: isKey(SECTIONS, patch.section) ? patch.section : base.section,
    material: isKey(MATERIALS, patch.material) ? patch.material : base.material,
  };
}

const number = (label: string, symbol: string, unit: string | undefined, digits: number) =>
  ({ kind: 'number', label, symbol, ...(unit ? { unit } : {}), digits }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

export const bucklingSim: SimDefinition = {
  key: 'buckling',
  params: [
    { id: 'load', kind: 'number', label: 'Kolonun üstündeki yük', symbol: 'P', unit: 'kN', digits: 1 },
    { id: 'length', kind: 'number', label: 'Kolonun boyu', symbol: 'L', unit: 'm', digits: 1 },
    {
      id: 'ends',
      kind: 'choice',
      label: 'Uç bağlantıları',
      symbol: '',
      options: [
        { value: 'pinned', label: 'İki ucu mafsallı' },
        { value: 'cantilever', label: 'Bir ucu serbest' },
        { value: 'fixedPinned', label: 'Ankastre ve mafsallı' },
        { value: 'fixed', label: 'İki ucu ankastre' },
      ],
    },
    {
      id: 'section',
      kind: 'choice',
      label: 'Kesit',
      symbol: '',
      options: [
        { value: 'round', label: 'Çubuk, Ø20\u202fmm' },
        { value: 'flat', label: 'Lama, 40 × 8\u202fmm' },
      ],
    },
    {
      id: 'material',
      kind: 'choice',
      label: 'Malzeme ve akma dayanımı',
      symbol: '',
      options: [
        { value: 'strong', label: 'Çelik, 500\u202fMPa' },
        { value: 'steel', label: 'Çelik, 250\u202fMPa' },
        { value: 'aluminium', label: 'Alüminyum, 250\u202fMPa' },
      ],
      hint: 'Elastisite modülü E çeliklerde 200\u202fGPa, alüminyumda 70\u202fGPa.',
    },
  ],
  quantities: {
    load: number('Kolonun üstündeki yük', 'P', 'kN', 1),
    length: number('Kolonun boyu', 'L', 'm', 1),
    effective: number('Etkin boy', 'KL', 'm', 2),
    slenderness: number('Narinlik oranı', 'λ', undefined, 0),
    limit: number('Euler için en küçük narinlik', 'λ_s', undefined, 0),
    critical: number('Kritik yük', 'P_kr', 'kN', 1),
    ratio: number('Yükün kritik yüke oranı', 'P/P_kr', undefined, 2),
    criticalStress: number('Kritik gerilme', 'σ_kr', 'MPa', 0),
    crush: number('Ezilme yükü', 'A·σ_akma', 'kN', 1),
    growth: number('Eğriliğin büyümesi', '1/(1 − P/P_kr)', undefined, 1),
    yield: number('Akma dayanımı', 'σ_akma', 'MPa', 0),
    modulus: number('Elastisite modülü', 'E', 'GPa', 0),
    stocky: flag('Bodur kolon: Euler geçersiz'),
    buckled: flag('Kolon burkuldu'),
    crushed: flag('Kolon ezildi'),
    stands: flag('Kolon yükü taşıyor'),
  },
  highlights: [],
  validity: {
    invalidWhen: ['stocky'],
    doubtfulWhen: [],
    affected: ['critical', 'criticalStress', 'ratio', 'growth'],
    note: 'Simülasyondaki kolon şu an bodur: önce akma gelir, Euler formülü onun için geçerli değil.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'load') return LOAD_RANGE;
    if (id === 'length') return LENGTH_RANGE;
    throw new Error(`buckling: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseBucklingParams(params);
    const material = MATERIALS[p.material];
    const r = solveColumn({ length: p.length, k: END_FACTORS[p.ends], section: SECTIONS[p.section], e: material.e, yield: material.yield });
    const ratio = r.stocky ? Number.NaN : p.load / r.critical;
    const buckled = ratio >= BUCKLED_FROM;
    const crushed = r.stocky && p.load >= r.crush;
    return {
      load: p.load,
      length: p.length,
      effective: r.effective,
      slenderness: r.slenderness,
      limit: r.limit,
      critical: r.stocky ? Number.NaN : r.critical,
      ratio,
      criticalStress: r.stocky ? Number.NaN : r.criticalStress,
      crush: r.crush,
      growth: buckled ? Number.NaN : growthFactor(ratio),
      yield: material.yield,
      modulus: material.e,
      stocky: r.stocky,
      buckled,
      crushed,
      stands: !buckled && !crushed,
    };
  },
};

/** Tablonun, tuvalin ve özetin ortak yazımı: değeri olmayan okuma birimsiz tek çizgidir. */
export function bucklingText(q: SimQuantities, id: string): string {
  const value = q[id];
  if (typeof value === 'number' && !Number.isFinite(value)) return '—';
  if (id === 'growth') return (value as number) > GROWTH_SHOWN ? `${GROWTH_SHOWN} kattan çok` : `${formatById(bucklingSim, q, id)} kat`;
  return formatById(bucklingSim, q, id);
}
