import { tieUnits } from '@/lib/format';
import { logMean, solveExchanger, transferUnits, type Arrangement, type Exchanger } from '@/lib/physics/exchanger';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Aynı duvar, aynı iki su akımı, iki akış düzeni: aynı yönlü ve ters (`physics/exchanger.ts`). Öğrenci ısı geçiş
 * alanını (`area`) ve soğuk suyun debisini (`cold`) değiştirir; ikisi de iki düzende ortaktır. Girişler, sıcak suyun
 * debisi ve U sabittir; sabitler tipik, yuvarlatılmış değerlerdir.
 */
export const HOT_IN = 80;
export const COLD_IN = 20;
/** Sıcak suyun debisi [kg/s] */
const HOT_FLOW = 0.1;
/** Suyun özgül ısısı [J/(kg·K)] */
const WATER_HEAT = 4180;
/** Toplam ısı geçiş katsayısı U [W/(m²·K)] */
export const OVERALL_U = 1000;

const RANGES: Readonly<Record<'area' | 'cold', NumberRange>> = {
  area: { min: 0.2, max: 1.6, step: 0.1 },
  cold: { min: 0.05, max: 0.2, step: 0.01 },
};
/** Çizimin sabit ölçeği: en büyük alan [m²] */
export const AREA_FULL = RANGES.area.max;

export interface ExchangerParams {
  /** Isı geçiş alanı [m²] */
  area: number;
  /** Soğuk suyun debisi [kg/s] */
  cold: number;
}
const DEFAULTS: ExchangerParams = { area: 0.4, cold: 0.1 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa ve adıma oturtur; ikili gösterimin artığını atar. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseExchangerParams(params: SimParams): ExchangerParams {
  const { area = DEFAULTS.area, cold = DEFAULTS.cold } = params;
  if (!isFiniteNumber(area) || area <= 0) throw new TypeError(`exchanger: "area" geçersiz (gelen: ${JSON.stringify(area)})`);
  if (!isFiniteNumber(cold) || cold <= 0) throw new TypeError(`exchanger: "cold" geçersiz (gelen: ${JSON.stringify(cold)})`);
  return { area, cold };
}

export const exchangerOf = ({ area, cold }: ExchangerParams): Exchanger => ({
  hotIn: HOT_IN,
  coldIn: COLD_IN,
  hotRate: HOT_FLOW * WATER_HEAT,
  coldRate: cold * WATER_HEAT,
  u: OVERALL_U,
  area,
});

const number = (label: string, symbol: string, unit: string | undefined, digits: number) =>
  ({ kind: 'number', label, symbol, digits, ...(unit ? { unit } : {}) }) as const;

function readings(kind: Arrangement, x: Exchanger) {
  const { heat, effectiveness, hotOut, coldOut, ends } = solveExchanger(kind, x);
  return { heat: heat / 1000, effectiveness, hotOut, coldOut, mean: logMean(...ends) };
}

export const exchangerSim: SimDefinition = {
  key: 'exchanger',
  params: [
    {
      id: 'area', kind: 'number', label: 'Isı geçiş alanı', symbol: 'A', unit: 'm²', digits: 1,
      hint: tieUnits(`İki düzende de aynı. U = ${OVERALL_U} W/(m²·K), sabit.`),
    },
    {
      id: 'cold', kind: 'number', label: 'Soğuk suyun debisi', symbol: '', unit: 'kg/s', digits: 2,
      hint: tieUnits('Sıcak suyun debisi hep 0,10 kg/s.'),
    },
  ],
  quantities: {
    area: number('Isı geçiş alanı', 'A', 'm²', 1),
    cold: number('Soğuk suyun debisi', '', 'kg/s', 2),
    hotIn: number('Sıcak suyun giriş sıcaklığı', '', '°C', 0),
    coldIn: number('Soğuk suyun giriş sıcaklığı', '', '°C', 0),
    ntu: number('Geçiş birimi sayısı', 'NTU', undefined, 2),
    heatPar: number('Aynı yönlü akışta geçen ısı', 'Q', 'kW', 1),
    heatCtr: number('Ters akışta geçen ısı', 'Q', 'kW', 1),
    hotOutPar: number('Aynı yönlü akışta sıcak suyun çıkış sıcaklığı', '', '°C', 1),
    hotOutCtr: number('Ters akışta sıcak suyun çıkış sıcaklığı', '', '°C', 1),
    coldOutPar: number('Aynı yönlü akışta soğuk suyun çıkış sıcaklığı', '', '°C', 1),
    coldOutCtr: number('Ters akışta soğuk suyun çıkış sıcaklığı', '', '°C', 1),
    meanPar: number('Aynı yönlü akışta logaritmik ortalama fark', 'ΔT_lm', '°C', 1),
    meanCtr: number('Ters akışta logaritmik ortalama fark', 'ΔT_lm', '°C', 1),
    effPar: number('Aynı yönlü akışta etkenlik', 'ε', undefined, 2),
    effCtr: number('Ters akışta etkenlik', 'ε', undefined, 2),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'area' || id === 'cold') return RANGES[id];
    throw new Error(`exchanger: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: 'area' | 'cold'): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { area: pick('area'), cold: pick('cold') };
  },
  solve(params): SimQuantities {
    const p = parseExchangerParams(params);
    const x = exchangerOf(p);
    const [par, ctr] = [readings('parallel', x), readings('counter', x)];
    return {
      ...p,
      hotIn: x.hotIn,
      coldIn: x.coldIn,
      ntu: transferUnits(x),
      heatPar: par.heat,
      heatCtr: ctr.heat,
      hotOutPar: par.hotOut,
      hotOutCtr: ctr.hotOut,
      coldOutPar: par.coldOut,
      coldOutCtr: ctr.coldOut,
      meanPar: par.mean,
      meanCtr: ctr.mean,
      effPar: par.effectiveness,
      effCtr: ctr.effectiveness,
    };
  },
};
