import { solveCarnot } from '@/lib/physics/carnot';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Carnot çevrimi. Kontroller iki kaynağın mutlak sıcaklığı ve bir çevrimde alınan ısı. Aralıklar örtüşmez:
 * sıcak kaynak soğuk kaynaktan hep en az 100 K sıcaktır, çevrim her durumda iş verir.
 */
export const TH_RANGE: NumberRange = { min: 550, max: 1000, step: 10 };
export const TL_RANGE: NumberRange = { min: 200, max: 450, step: 10 };
export const QH_RANGE: NumberRange = { min: 600, max: 1200, step: 100 };
const RANGES = { th: TH_RANGE, tl: TL_RANGE, qh: QH_RANGE } as const;
type ParamId = keyof typeof RANGES;

export type CarnotParams = Record<ParamId, number>;

const DEFAULTS: CarnotParams = { th: 600, tl: 450, qh: 1000 };
const IDS = Object.keys(DEFAULTS) as ParamId[];

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** Yalnızca gösterim: kelvinin °C karşılığı. Hiçbir hesap bu sayıyı kullanmaz. */
const shownCelsius = (kelvin: number): number => kelvin - 273.15;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseCarnotParams(params: SimParams): CarnotParams {
  const read = (id: ParamId): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || value <= 0) throw new TypeError(`carnot: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { th: read('th'), tl: read('tl'), qh: read('qh') };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const carnotSim: SimDefinition = {
  key: 'carnot',
  params: [
    { id: 'th', kind: 'number', label: 'Sıcak kaynağın sıcaklığı', symbol: 'TH', unit: 'K', digits: 0 },
    { id: 'tl', kind: 'number', label: 'Soğuk kaynağın sıcaklığı', symbol: 'TL', unit: 'K', digits: 0 },
    { id: 'qh', kind: 'number', label: 'Bir çevrimde alınan ısı', symbol: 'QH', unit: 'kJ', digits: 0 },
  ],
  quantities: {
    th: number('Sıcak kaynağın sıcaklığı', 'TH', 'K', 0),
    tl: number('Soğuk kaynağın sıcaklığı', 'TL', 'K', 0),
    thC: number('Sıcak kaynağın sıcaklığı, °C', 'TH', '°C', 0),
    tlC: number('Soğuk kaynağın sıcaklığı, °C', 'TL', '°C', 0),
    qh: number('Alınan ısı', 'QH', 'kJ', 0),
    ql: number('Atılan ısı', 'QL', 'kJ', 0),
    w: number('İş', 'W', 'kJ', 0),
    efficiency: number('Carnot verimi', 'η', '%', 0),
    ds: number('Entropi değişimi', 'ΔS', 'kJ/K', 2),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`carnot: "${id}" sayısal bir parametre değil`);
    return RANGES[id as ParamId];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: ParamId): number => [patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id];
    return Object.fromEntries(IDS.map((id) => [id, toRange(pick(id), RANGES[id])]));
  },
  solve(params): SimQuantities {
    const p = parseCarnotParams(params);
    const { ds, ql, w, efficiency } = solveCarnot(p);
    return { ...p, thC: shownCelsius(p.th), tlC: shownCelsius(p.tl), ql, w, efficiency: 100 * efficiency, ds };
  },
};
