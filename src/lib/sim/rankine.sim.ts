import { solveRankine, type RankineInput } from '@/lib/physics/rankine';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Basit ideal Rankine çevrimi. Aralıklar buhar tablosunun içindedir ve iki durumu dışlar: türbin girişi her zaman
 * kızgındır (350 °C, 14 MPa'nın 337 °C'lik kaynama sıcaklığının üstünde), türbin çıkışı her zaman ıslaktır.
 */
export const PB_RANGE: NumberRange = { min: 3, max: 14, step: 1 };
export const T3_RANGE: NumberRange = { min: 350, max: 550, step: 10 };
export const PK_RANGE: NumberRange = { min: 5, max: 75, step: 5 };
const RANGES = { pb: PB_RANGE, t3: T3_RANGE, pk: PK_RANGE } as const;
type ParamId = keyof typeof RANGES;

export type RankineParams = RankineInput;

const DEFAULTS: RankineParams = { pb: 3, t3: 350, pk: 75 };
const IDS = Object.keys(DEFAULTS) as ParamId[];

/** Kuruluk derecesinin iki basamakla yazılan değeri bunun altındaysa damlalar kanatları aşındırır (kabaca). */
export const DRY_LIMIT = 0.895;

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz; tablonun dışı hata verir. */
export function parseRankineParams(params: SimParams): RankineParams {
  const read = (id: ParamId): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || value <= 0) throw new TypeError(`rankine: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { pb: read('pb'), t3: read('t3'), pk: read('pk') };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const rankineSim: SimDefinition = {
  key: 'rankine',
  params: [
    { id: 'pk', kind: 'number', label: 'Kondenser basıncı', symbol: 'Pk', unit: 'kPa', digits: 0 },
    { id: 't3', kind: 'number', label: 'Türbin girişindeki sıcaklık', symbol: 'T3', unit: '°C', digits: 0 },
    { id: 'pb', kind: 'number', label: 'Kazan basıncı', symbol: 'Pb', unit: 'MPa', digits: 0 },
  ],
  quantities: {
    pk: number('Kondenser basıncı', 'Pk', 'kPa', 0),
    t3: number('Türbin girişindeki sıcaklık', 'T3', '°C', 0),
    pb: number('Kazan basıncı', 'Pb', 'MPa', 0),
    efficiency: number('Rankine verimi', 'η', '%', 1),
    carnot: number('Carnot verimi', 'ηC', '%', 1),
    x4: number('Türbin çıkışının kuruluk derecesi', 'x4', '', 2),
    wt: number('Türbin işi', 'wt', 'kJ/kg', 0),
    wp: number('Pompa işi', 'wp', 'kJ/kg', 1),
    qin: number('Kazanda alınan ısı', 'qg', 'kJ/kg', 0),
    qout: number('Kondenserde atılan ısı', 'qç', 'kJ/kg', 0),
    tm: number('Isının alındığı ortalama sıcaklık', 'Tm', '°C', 0),
    tk: number('Kondenserin sıcaklığı', 'Tk', '°C', 0),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`rankine: "${id}" sayısal bir parametre değil`);
    return RANGES[id as ParamId];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: ParamId): number => [patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id];
    return Object.fromEntries(IDS.map((id) => [id, toRange(pick(id), RANGES[id])]));
  },
  solve(params): SimQuantities {
    const p = parseRankineParams(params);
    const { efficiency, carnot, x4, wt, wp, qin, qout, tm, tk } = solveRankine(p);
    return { ...p, efficiency: 100 * efficiency, carnot: 100 * carnot, x4, wt, wp, qin, qout, tm, tk };
  },
};
