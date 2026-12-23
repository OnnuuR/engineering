import { AUSTENITE_MAX, pearliteAt, phasesAt, sharesAt, structureAt, type Alloy } from '@/lib/physics/ironcarbon';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Demir-karbon diyagramının çelik bölgesi. Sıcaklığın adımı 2 °C'dir ve 727 °C'ye uğramaz: orada üç faz birlikte
 * bulunur, paylar belirsizdir. Karbonun adımı %0,40, %0,76 ve %1,20'yi içerir.
 */
export const T_RANGE: NumberRange = { min: 400, max: 1000, step: 2 };
export const C_RANGE: NumberRange = { min: 0, max: AUSTENITE_MAX, step: 0.02 };
const RANGES = { t: T_RANGE, c: C_RANGE } as const;
type ParamId = keyof typeof RANGES;

export type IroncarbonParams = Alloy;

const DEFAULTS: IroncarbonParams = { t: 920, c: 0.4 };
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa ve adıma oturtur; 0,02'lik adımların kayan nokta artığı yüzde birin altında yuvarlanır. */
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 100) / 100;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz; modelin dışı hata verir. */
export function parseIroncarbonParams(params: SimParams): IroncarbonParams {
  const read = (id: ParamId): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`ironcarbon: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { t: read('t'), c: read('c') };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const ironcarbonSim: SimDefinition = {
  key: 'ironcarbon',
  params: [
    { id: 't', kind: 'number', label: 'Sıcaklık', symbol: 'T', unit: '°C', digits: 0 },
    { id: 'c', kind: 'number', label: 'Karbon yüzdesi', symbol: 'C', unit: '%', digits: 2 },
  ],
  quantities: {
    t: number('Sıcaklık', 'T', '°C', 0),
    c: number('Karbon yüzdesi', 'C', '%', 2),
    left: number('Bağ çizgisinin sol ucu', '', '%', 2),
    right: number('Bağ çizgisinin sağ ucu', '', '%', 2),
    ferrite: number('Ferritin payı', 'α', '%', 1),
    austenite: number('Östenitin payı', 'γ', '%', 1),
    cementite: number('Sementitin payı', 'Fe3C', '%', 1),
    before: number('Önce ayrılan fazın payı', '', '%', 1),
    pearlite: number('Perlitin payı', '', '%', 1),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`ironcarbon: "${id}" sayısal bir parametre değil`);
    return RANGES[id as ParamId];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: ParamId): number => toRange([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { t: pick('t'), c: pick('c') };
  },
  /** Tek fazlı bölgede bağ çizgisi yoktur: iki uç da alaşımın kendi karbonudur. */
  solve(params): SimQuantities {
    const p = parseIroncarbonParams(params);
    const [left, right = left] = phasesAt(p);
    const { ferrit, östenit, sementit } = sharesAt(p);
    const { core } = structureAt(p);
    return {
      ...p, left: left.c, right: right.c, ferrite: 100 * ferrit, austenite: 100 * östenit, cementite: 100 * sementit,
      before: core > 0 && core < 1 ? 100 * (1 - core) : 0, pearlite: 100 * pearliteAt(p),
    };
  },
};
