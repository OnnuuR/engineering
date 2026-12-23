import {
  CRITICAL_ANGLE, WEIGHT, carryingSpeed, dynamicPressure, liftCoefficient, liftPerSpan, raisedTufts, separationPoint,
} from '@/lib/physics/stall';
import { alphaText } from './airfoil.sim';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Üst yüzüne on yün iplik yapıştırılmış simetrik kanat (`physics/stall.ts`). Öğrenci hücum açısını (`alpha`) ve hava
 * hızını (`v`) değiştirir; ağırlık 1000 N/m, veter 1 m sabittir. Açı ayrılmanın yerini, hız yalnızca taşımanın boyunu
 * belirler.
 */
const RANGES: Readonly<Record<'alpha' | 'v', NumberRange>> = {
  alpha: { min: 0, max: 20, step: 1 },
  v: { min: 30, max: 50, step: 1 },
};

export interface StallParams {
  /** Hücum açısı [°]; artı: burun yukarı */
  alpha: number;
  /** Serbest akım hızı [m/s] */
  v: number;
}
const DEFAULTS: StallParams = { alpha: 18, v: 38 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa ve adıma oturtur. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseStallParams(params: SimParams): StallParams {
  const { alpha = DEFAULTS.alpha, v = DEFAULTS.v } = params;
  if (!isFiniteNumber(alpha) || alpha < 0 || alpha > 90) throw new TypeError(`stall: "alpha" geçersiz (gelen: ${JSON.stringify(alpha)})`);
  if (!isFiniteNumber(v) || v <= 0) throw new TypeError(`stall: "v" geçersiz (gelen: ${JSON.stringify(v)})`);
  return { alpha, v };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const stallSim: SimDefinition = {
  key: 'stall',
  params: [
    { id: 'alpha', kind: 'number', label: 'Hücum açısı', symbol: 'α', unit: '°', digits: 0, valueText: alphaText, hint: 'Burnun, gelen havaya göre ne kadar yukarı baktığı.' },
    { id: 'v', kind: 'number', label: 'Serbest akım hızı', symbol: 'V', unit: 'm/s', digits: 0 },
  ],
  quantities: {
    alpha: number('Hücum açısı', 'α', '°', 0),
    v: number('Serbest akım hızı', 'V', 'm/s', 0),
    /** Açıklığın metresi başına [N/m] */
    lift: number('Taşıma', 'L′', 'N/m', 0),
    weight: number('Ağırlık', 'W′', 'N/m', 0),
    cl: number('Taşıma katsayısı', 'c_l', '', 2),
    /** Veterin payı: 1 firar kenarı, 0 burun */
    xa: number('Ayrılma noktası', 'x_a/c', '', 2),
    tufts: number('Ayaktaki iplik', '', '', 0),
    /** Bu açıda taşımanın ağırlığa eşit olduğu hız; 0°'de yoktur (sonsuz) */
    carry: number('Bu açıda ağırlığı taşıyan hız', '', 'm/s', 1),
    /** Ağırlığı taşıyan en küçük hız: kritik açıdaki */
    stallSpeed: number('Perdövites hızı', 'V_s', 'm/s', 1),
    q: { kind: 'pressure', label: 'Dinamik basınç', symbol: '½ρV²' },
    stalled: { kind: 'flag', label: 'Kanat perdöviteste', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'alpha' || id === 'v') return RANGES[id];
    throw new Error(`stall: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: 'alpha' | 'v'): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { alpha: pick('alpha'), v: pick('v') };
  },
  solve(params): SimQuantities {
    const { alpha, v } = parseStallParams(params);
    return {
      alpha,
      v,
      lift: liftPerSpan(alpha, v),
      weight: WEIGHT,
      cl: liftCoefficient(alpha),
      xa: separationPoint(alpha),
      tufts: raisedTufts(alpha),
      carry: carryingSpeed(alpha),
      stallSpeed: carryingSpeed(CRITICAL_ANGLE),
      q: dynamicPressure(v),
      stalled: alpha > CRITICAL_ANGLE,
    };
  },
};
