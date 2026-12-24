import { formatNumber } from '@/lib/format';
import { solveRefrigeration } from '@/lib/physics/refrigeration';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Buhar sıkıştırmalı soğutma. Dolabın içi ve mutfak sabittir; aralıklar akışkanı her durumda dolaptan soğuk ve
 * mutfaktan sıcak tutar, bu yüzden iki ısı oku da hep aşağı bakar. Enerjiler dolaptan alınan 100 kJ içindir.
 */
export const ROOM = { fridge: 4, kitchen: 25 } as const;
export const ABSORBED = 100;

const RANGES = {
  ty: { min: 30, max: 60, step: 1 },
  tb: { min: -30, max: 0, step: 1 },
  eta: { min: 70, max: 100, step: 5 },
} as const satisfies Record<string, NumberRange>;
type ParamId = keyof typeof RANGES;

/** Yoğuşma ve buharlaşma sıcaklığı [°C], kompresörün izentropik verimi [%] */
export type RefrigerationParams = Record<ParamId, number>;

const DEFAULTS: RefrigerationParams = { ty: 60, tb: -10, eta: 70 };
const IDS = Object.keys(DEFAULTS) as ParamId[];

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz; tablonun dışı hata verir. */
export function parseRefrigerationParams(params: SimParams): RefrigerationParams {
  const read = (id: ParamId): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`refrigeration: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { ty: read('ty'), tb: read('tb'), eta: read('eta') };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const refrigerationSim: SimDefinition = {
  key: 'refrigeration',
  params: [
    { id: 'ty', kind: 'number', label: 'Yoğuşma sıcaklığı', symbol: 'T_y', unit: '°C', digits: 0 },
    {
      id: 'tb', kind: 'number', label: 'Buharlaşma sıcaklığı', symbol: 'T_b', unit: '°C', digits: 0,
      valueText: (value) => (value < 0 ? `sıfırın altında ${formatNumber(-value, 0)}\u202f°C` : `${formatNumber(value, 0)}\u202f°C`),
    },
    { id: 'eta', kind: 'number', label: 'Kompresör verimi', symbol: 'η_k', unit: '%', digits: 0 },
  ],
  quantities: {
    ty: number('Yoğuşma sıcaklığı', 'T_y', '°C', 0),
    tb: number('Buharlaşma sıcaklığı', 'T_b', '°C', 0),
    eta: number('Kompresör verimi', 'η_k', '%', 0),
    cop: number('Etkinlik katsayısı', 'COP', '', 2),
    carnot: number('Carnot sınırı', '', '', 2),
    ql: number('Dolaptan alınan ısı', 'Q_L', 'kJ', 0),
    w: number('Kompresörün işi', 'W', 'kJ', 1),
    qh: number('Mutfağa verilen ısı', 'Q_H', 'kJ', 1),
    lift: number('Asansörün yolu', 'T_y − T_b', '°C', 0),
    t2: number('Kompresör çıkışının sıcaklığı', 'T₂', '°C', 0),
    low: number('Buharlaştırıcının basıncı', '', 'kPa', 0),
    high: number('Kondenserin basıncı', '', 'kPa', 0),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`refrigeration: "${id}" sayısal bir parametre değil`);
    return RANGES[id as ParamId];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: ParamId): number => [patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id];
    return Object.fromEntries(IDS.map((id) => [id, toRange(pick(id), RANGES[id])]));
  },
  solve(params): SimQuantities {
    const p = parseRefrigerationParams(params);
    const { cop, carnot, t2, low, high } = solveRefrigeration({ ...p, eta: p.eta / 100 });
    const w = ABSORBED / cop;
    return { ...p, cop, carnot, ql: ABSORBED, w, qh: ABSORBED + w, lift: p.ty - p.tb, t2, low, high };
  },
};
