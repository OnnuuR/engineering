import { V1, solveBoundaryWork, type BoundaryWorkInput } from '@/lib/physics/boundarywork';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Sınır işi. Kontroller yolun biçimi (genişlemenin başlangıç basıncında yapılan payı), bitiş hacmi ve başlangıç
 * basıncı. Pay yüzdeyle saklanır (kaydırıcının değeri); hesap 0-1 arasını kullanır.
 */
export const F_RANGE: NumberRange = { min: 0, max: 100, step: 5 };
export const V2_RANGE: NumberRange = { min: 0.15, max: 0.3, step: 0.01 };
export const P1_RANGE: NumberRange = { min: 200, max: 600, step: 50 };
const RANGES = { f: F_RANGE, v2: V2_RANGE, p1: P1_RANGE } as const;
type ParamId = keyof typeof RANGES;

/** `f` yüzdedir. */
export type BoundaryWorkParams = Record<ParamId, number>;

const DEFAULTS: BoundaryWorkParams = { f: 100, v2: 0.3, p1: 300 };
const IDS = Object.keys(DEFAULTS) as ParamId[];

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa ve adıma oturtur; 0,01'lik adımın kayan nokta artığı (0,15 + 3 × 0,01) temizlenir. */
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  Number((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step).toFixed(6));

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseBoundaryWorkParams(params: SimParams): BoundaryWorkParams {
  const read = (id: ParamId): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || value < 0) throw new TypeError(`boundarywork: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { f: read('f'), v2: read('v2'), p1: read('p1') };
}

/** Fizik modelinin girdisi: pay 0-1 arasında. */
export const toInput = ({ f, v2, p1 }: BoundaryWorkParams): BoundaryWorkInput => ({ p1, v2, f: f / 100 });

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const boundaryworkSim: SimDefinition = {
  key: 'boundarywork',
  params: [
    { id: 'f', kind: 'number', label: 'Yüksek basınçta genişleme payı', symbol: 'f', unit: '%', digits: 0 },
    { id: 'v2', kind: 'number', label: 'Bitiş hacmi', symbol: 'V₂', unit: 'm³', digits: 2 },
    { id: 'p1', kind: 'number', label: 'Başlangıç basıncı', symbol: 'P₁', unit: 'kPa', digits: 0 },
  ],
  quantities: {
    f: number('Yüksek basınçta genişleme payı', 'f', '%', 0),
    v1: number('Başlangıç hacmi', 'V₁', 'm³', 2),
    v2: number('Bitiş hacmi', 'V₂', 'm³', 2),
    p1: number('Başlangıç basıncı', 'P₁', 'kPa', 0),
    p2: number('Bitiş basıncı', 'P₂', 'kPa', 0),
    w: number('Bu yolun işi', 'W', 'kJ', 1),
    wTop: number('En üst yolun işi', 'W_üst', 'kJ', 1),
    wIso: number('Sabit sıcaklıkta iş', 'W_T', 'kJ', 1),
    wNet: number('En üst yoldan gidip bu yoldan dönünce net iş', 'W_net', 'kJ', 1),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`boundarywork: "${id}" sayısal bir parametre değil`);
    return RANGES[id as ParamId];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: ParamId): number => [patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id];
    return Object.fromEntries(IDS.map((id) => [id, toRange(pick(id), RANGES[id])]));
  },
  solve(params): SimQuantities {
    const p = parseBoundaryWorkParams(params);
    const { p2, w, wTop, wIso, wNet } = solveBoundaryWork(toInput(p));
    return { ...p, v1: V1, p2, w, wTop, wIso, wNet };
  },
};
