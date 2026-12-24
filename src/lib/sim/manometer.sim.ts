import { formatNumber, joinValue, tieUnits } from '@/lib/format';
import { MANOMETER_DENSITY, bendOf, gaugeInLiquid, levelsOf, type ManometerLevels, type ManometerLiquid } from '@/lib/physics/manometer';
import { formatById } from './display';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Bir gaz tankına bağlı U borulu manometre (`physics/manometer.ts`). Öğrenci gazın basıncını, manometre sıvısını ve açık
 * kolun eğimini seçer. Kolların boyu, kesiti ve sıvının miktarı sabittir. Basınçlar gösterge basıncıdır ve kPa,
 * uzunluklar mm'dir.
 */
export const MANOMETER_RANGES: Readonly<Record<'p' | 'tilt', NumberRange>> = {
  p: { min: -3, max: 3, step: 0.1 },
  tilt: { min: 10, max: 90, step: 5 },
};
/** Kolların boyu ve kollardaki sıvının toplam boyu, dirseğin yarıçapı [mm] */
export const TUBE = { arm: 400, bend: 45 } as const;

export interface ManometerParams {
  /** Tanktaki gazın gösterge basıncı [kPa] */
  p: number;
  fluid: ManometerLiquid;
  /** Açık kolun yatayla açısı [°] */
  tilt: number;
}
const DEFAULTS: ManometerParams = { p: 0, fluid: 'water', tilt: 90 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isLiquid = (value: unknown): value is ManometerLiquid => typeof value === 'string' && Object.hasOwn(MANOMETER_DENSITY, value);
/** Aralığa ve adıma oturtur; kayan nokta artığı ve eksi sıfır kalmaz. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6 + 0;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseManometerParams(params: SimParams): ManometerParams {
  const bad = (id: string): never => {
    throw new TypeError(`manometer: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { p = DEFAULTS.p, fluid = DEFAULTS.fluid, tilt = DEFAULTS.tilt } = params;
  return {
    p: isFiniteNumber(p) ? p : bad('p'),
    fluid: isLiquid(fluid) ? fluid : bad('fluid'),
    tilt: isFiniteNumber(tilt) && tilt > 0 && tilt <= 90 ? tilt : bad('tilt'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): ManometerParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: 'p' | 'tilt'): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], MANOMETER_RANGES[id]);
  return { p: next('p'), fluid: isLiquid(patch.fluid) ? patch.fluid : base.fluid, tilt: next('tilt') };
}

const inputOf = ({ p, fluid, tilt }: ManometerParams) => ({
  gauge: p * 1000,
  density: MANOMETER_DENSITY[fluid],
  tilt: (tilt * Math.PI) / 180,
  arm: TUBE.arm / 1000,
});
/** Yüzeylerin yeri [m] */
export const solveLevels = (params: ManometerParams): ManometerLevels => levelsOf(inputOf(params));
/** Borunun sıvı dolu bir yerindeki gösterge basıncı [kPa]; `height` kolların dibinden ölçülür [mm] */
export const readingAt = (params: ManometerParams, height: number): number => gaugeInLiquid(inputOf(params), solveLevels(params), height / 1000) / 1000;
/** Dirseğin en alt noktasının kolların dibinden yüksekliği [mm] */
export const lowestPoint = (tilt: number): number => bendOf((tilt * Math.PI) / 180, TUBE.bend).bottom;

/** Gazın basıncı, sözle: ekran okuyucu eksi işaretini atlayabilir, "1,5 kPa düşük" atlanmaz. */
export function againstAir(p: number): string {
  if (Math.abs(p) < 1e-9) return 'havanınkiyle aynı';
  return `havanınkinden ${joinValue({ value: formatNumber(Math.abs(p), 1), unit: 'kPa' })} ${p > 0 ? 'yüksek' : 'düşük'}`;
}

const kPa = (label: string, symbol: string) => ({ kind: 'number', label, symbol, unit: 'kPa', digits: 1 }) as const;
const mm = (label: string, symbol: string) => ({ kind: 'number', label, symbol, unit: 'mm', digits: 1 }) as const;
const density = (fluid: ManometerLiquid): string => formatNumber(MANOMETER_DENSITY[fluid], 0);

export const manometerSim: SimDefinition = {
  key: 'manometer',
  params: [
    {
      id: 'p',
      kind: 'number',
      label: 'Tanktaki gazın basıncı',
      symbol: 'p',
      unit: 'kPa',
      digits: 1,
      hint: 'Gösterge basıncı: dışarıdaki havaya göre. Eksi değerde gazın basıncı havanınkinden düşüktür.',
      valueText: againstAir,
    },
    {
      id: 'fluid',
      kind: 'choice',
      label: 'Manometre sıvısı',
      symbol: 'ρ_m',
      options: [
        { value: 'water', label: 'Su' },
        { value: 'oil', label: 'Yağ' },
        { value: 'mercury', label: 'Cıva' },
      ],
      hint: tieUnits(`Yoğunluk ρ_m: su ${density('water')}, manometre yağı ${density('oil')}, cıva ${density('mercury')} kg/m³.`),
    },
    {
      id: 'tilt',
      kind: 'number',
      label: 'Açık kolun eğimi',
      symbol: 'θ',
      unit: '°',
      digits: 0,
      hint: tieUnits(`Yataydan ölçülür: 90° dik kol. Kolun boyu ${TUBE.arm} mm; yattıkça daha küçük basınçta taşar.`),
    },
  ],
  quantities: {
    p: kPa('Tanktaki gazın basıncı', 'p'),
    tilt: { kind: 'number', label: 'Açık kolun eğimi', symbol: 'θ', unit: '°', digits: 0 },
    rho: { kind: 'number', label: 'Manometre sıvısının yoğunluğu', symbol: 'ρ_m', unit: 'kg/m³', digits: 0 },
    h: mm('Yüzeylerin düşey farkı', 'h'),
    len: mm('Eğik kol boyunca uzunluk', 'L'),
    /** Alçak duran yüzeyin düzeyinde, iki koldaki ortak basınç: gazınki ile havanınkinden büyük olanı */
    level: kPa('Yatay çizginin iki ucunda basınç', ''),
    /** Soldaki yüzeyden dibe inerken eklenen, dipten sağdaki yüzeye çıkarken çıkan basınç */
    down: kPa('Soldaki yüzeyden dibe inerken eklenen', ''),
    up: kPa('Dipten sağdaki yüzeye çıkarken çıkan', ''),
    rightHigher: { kind: 'flag', label: 'Sağdaki yüzey yukarıda', symbol: '' },
    leftHigher: { kind: 'flag', label: 'Soldaki yüzey yukarıda', symbol: '' },
    spills: { kind: 'flag', label: 'Sıvı açık uçtan taşıyor', symbol: '' },
  },
  highlights: [],
  validity: {
    invalidWhen: ['spills'],
    doubtfulWhen: [],
    affected: ['h', 'len', 'level', 'down', 'up'],
    note: 'Bu ayarda sıvı açık uçtan taşıyor; manometre bir şey okumaz. Kolu dikleştir ya da basıncı azalt.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'p' || id === 'tilt') return MANOMETER_RANGES[id];
    throw new Error(`manometer: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const known = parseManometerParams(params);
    const { rise, length, spills } = solveLevels(known);
    // Sıvı taşarken duran bir sütun yoktur: ne fark ne uzunluk ne de yoldaki basınç okunur.
    const read = (value: number): number => (spills ? Number.NaN : value);
    const deepest = readingAt(known, lowestPoint(known.tilt));
    return {
      p: known.p,
      tilt: known.tilt,
      rho: MANOMETER_DENSITY[known.fluid],
      h: read(Math.abs(rise) * 1000),
      len: read(length * 1000),
      level: read(Math.max(known.p, 0)),
      down: read(deepest - known.p),
      up: read(deepest),
      rightHigher: !spills && known.p > 0,
      leftHigher: known.p < 0,
      spills,
    };
  },
};

/** Tablonun, tuvalin ve özetin ortak yazımı: sayı yoksa birimsiz tek tire ("— mm" değil). */
export function manometerText(q: SimQuantities, id: string): string {
  const value = q[id];
  return typeof value === 'number' && !Number.isFinite(value) ? '—' : formatById(manometerSim, q, id);
}
