import { sectionOf, stressAt, type Web } from '@/lib/physics/flexure';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Eğilme gerilmesi: 100 × 20 mm çelik levha ve altındaki gövde. Bütün ızgarada en büyük gerilme 217,5 MPa'dır:
 * 250 MPa'lık çelik akmaz, model her durumda geçerlidir.
 */
const RANGES = {
  h: { min: 0, max: 100, step: 1 },
  b: { min: 10, max: 100, step: 10 },
  moment: { min: 0, max: 1000, step: 50 },
} as const satisfies Record<string, NumberRange>;
type ParamId = keyof typeof RANGES;

export interface FlexureParams extends Web {
  /** Eğilme momenti [N·m]; alt yüzü çeken moment artıdır */
  moment: number;
}

const DEFAULTS: FlexureParams = { h: 0, b: 10, moment: 1000 };
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number => min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz; eksi ölçü ve moment hata verir. */
export function parseFlexureParams(params: SimParams): FlexureParams {
  const read = (id: ParamId): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || value < 0) throw new TypeError(`flexure: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { h: read('h'), b: read('b'), moment: read('moment') };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const flexureSim: SimDefinition = {
  key: 'flexure',
  // Kalınlığın simgesi t'dir: b, sayfadaki dikdörtgen formülünün (W = bH²/6) genişliğidir.
  params: [
    { id: 'h', ...number('Gövdenin yüksekliği', 'h', 'mm', 0) },
    { id: 'b', ...number('Gövdenin kalınlığı', 't', 'mm', 0) },
    { id: 'moment', ...number('Eğilme momenti', 'M', 'N·m', 0) },
  ],
  quantities: {
    h: number('Gövdenin yüksekliği', 'h', 'mm', 0),
    b: number('Gövdenin kalınlığı', 't', 'mm', 0),
    moment: number('Eğilme momenti', 'M', 'N·m', 0),
    tension: number('Alt yüzde çekme', 'σ_alt', 'MPa', 1),
    compression: number('Üst yüzde basma', 'σ_üst', 'MPa', 1),
    centroid: number('Tarafsız eksen, üst yüzden', 'ȳ', 'mm', 1),
    middle: number('Yüksekliğin ortası, üst yüzden', 'H/2', 'mm', 1),
    offset: number('Tarafsız eksen, ortadan yukarı', '', 'mm', 1),
    c: number('En uzak yüzün eksene uzaklığı', 'c', 'mm', 1),
    inertia: number('Atalet momenti', 'I', 'mm⁴', 0),
    modulus: number('Mukavemet momenti', 'W = I/c', 'mm³', 0),
    area: number('Kesit alanı', 'A', 'mm²', 0),
    depth: number('Kesitin yüksekliği', 'H', 'mm', 0),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`flexure: "${id}" sayısal bir parametre değil`);
    return RANGES[id as ParamId];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: ParamId): number => toRange([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { h: pick('h'), b: pick('b'), moment: pick('moment') };
  },
  solve(params): SimQuantities {
    const p = parseFlexureParams(params);
    const section = sectionOf(p);
    const middle = section.depth / 2;
    return {
      ...p,
      ...section,
      middle,
      offset: middle - section.centroid,
      tension: stressAt(section, p.moment, section.depth),
      compression: Math.abs(stressAt(section, p.moment, 0)),
    };
  },
};
